import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { clearChats, loadChat, saveChat } from "../src/lib/agent";
import { loadReviews, saveReviews } from "../src/lib/agent-reviews";
import { backupText, readBackup } from "../src/lib/library";
import {
  initial,
  load,
  parseStore,
  save,
  serializeStore,
} from "../src/lib/tools";
import { isVault, openVault } from "../src/lib/vault-crypto";
import {
  changeVaultPassword,
  chatPrefix,
  enableVault,
  encryptBackup,
  flushVault,
  forgetVault,
  hasVault,
  ledgerKey,
  lockedVault,
  lockVault,
  privateStorage,
  reportPrefix,
  reviewsKey,
  stageVaultLedger,
  unlockVault,
  unsavedVault,
  vaultSaveError,
} from "../src/lib/vault-storage";
import { createWorkspace } from "../src/lib/workspaces";

const password = "first local password";
const next = "replacement password";
const prefs = "what-if.preferences.v1";
const scope = "Personal:primary:purchase";
const chat = chatPrefix + scope;
const report = reportPrefix + "USD";
const quote = '{"currency":"EUR","rate":"0.91"}';
const original = createWorkspace(initial(), {
  name: "Private studio",
  opening: 95280n,
  currency: "USD",
  reserve: 100n,
})!;
const onDisk = () => localStorage.getItem(ledgerKey)!;
const enable = () => enableVault(password, parseStore);
async function reopen(pass = password) {
  forgetVault();
  await unlockVault(pass, parseStore);
}

// Storage keys must be enumerable, while methods and the quota switch are not.
let full = false;
class LocalStorage {
  [key: string]: unknown;
  getItem(key: string) {
    return Object.hasOwn(this, key) ? String(this[key]) : null;
  }
  setItem(key: string, value: string) {
    if (full) throw new DOMException("Storage full", "QuotaExceededError");
    this[key] = value;
  }
  removeItem(key: string) {
    delete this[key];
  }
}

beforeEach(() => {
  full = false;
  vi.stubGlobal("localStorage", new LocalStorage());
  vi.stubGlobal("window", new EventTarget());
  save(original);
  saveChat(scope, [
    {
      id: "turn",
      question: "Private question",
      text: "Saved answer",
      plan: { tools: [] },
      results: [],
      revision: 0,
      day: "2027-03-01",
    },
  ]);
  saveReviews([
    {
      scope: "local:Personal:primary",
      topic: "cashflow",
      frequency: "weekly",
      started: "2027-03-01",
      checked: "2027-03-01",
      unread: false,
    },
  ]);
  localStorage.setItem(report, quote);
  localStorage.setItem(prefs, "dark");
});

afterEach(() => {
  forgetVault();
  vi.unstubAllGlobals();
});

test("migration encrypts all workspaces and private records but leaves preferences separate", async () => {
  await enable();
  expect(hasVault()).toBe(true);
  const sealed = onDisk();
  expect(isVault(sealed)).toBe(true);
  expect(sealed).not.toMatch(/Private studio|Private question|cashflow|0\.91/);
  expect(Object.keys(localStorage).sort()).toEqual([ledgerKey, prefs].sort());
  expect(privateStorage.getItem(prefs)).toBe("dark");
  privateStorage.setItem(prefs, "light");
  await flushVault();
  expect(localStorage.getItem(prefs)).toBe("light");
  expect(onDisk()).toBe(sealed);
  await reopen();
  expect(load()).toEqual(original);
  expect(loadChat(scope)[0].question).toBe("Private question");
  expect(loadReviews()[0].frequency).toBe("weekly");
  expect(privateStorage.getItem(report)).toBe(quote);
  expect(privateStorage.keys()).toContain(chat);
});

test("quota and concurrent changes during setup leave the original plaintext records intact", async () => {
  const before = { ...localStorage };
  full = true;
  await expect(enable()).rejects.toMatchObject({ name: "QuotaExceededError" });
  expect(hasVault()).toBe(false);
  expect({ ...localStorage }).toEqual(before);
  full = false;
  await expect(enableVault(password, () => save(initial()))).rejects.toThrow();
  expect(hasVault()).toBe(false);
  expect(load()).toEqual(initial());
  expect(loadChat(scope)).toHaveLength(1);
});

test("a locked vault blocks stale reads and writes even if migration cleanup was interrupted", async () => {
  await enable();
  forgetVault();
  const sealed = onDisk();
  localStorage.setItem(chat, "orphaned plaintext");
  expect(lockedVault()).toBe(true);
  expect(() => load()).toThrow();
  expect(() => privateStorage.getItem(chat)).toThrow();
  expect(() => privateStorage.keys()).toThrow();
  expect(() => save(initial())).toThrow();
  expect(() => privateStorage.setItem(report, "new")).toThrow();
  expect(() => privateStorage.removeItem(chat)).toThrow();
  expect(() => privateStorage.removeItem(reviewsKey)).toThrow();
  await expect(encryptBackup("private")).rejects.toThrow();
  await expect(
    stageVaultLedger(serializeStore(initial()), false),
  ).rejects.toThrow();
  await expect(unlockVault(next, parseStore)).rejects.toThrow();
  expect(hasVault()).toBe(false);
  expect(onDisk()).toBe(sealed);
  expect(localStorage.getItem(chat)).toBe("orphaned plaintext");
  await reopen();
  expect(localStorage.getItem(chat)).toBeNull();
  expect(loadChat(scope)).toHaveLength(1);
});

test("tampered ciphertext or an authenticated backup cannot be opened as device storage", async () => {
  await enable();
  const sealed = onDisk();
  const backup = await encryptBackup(backupText(original));
  forgetVault();
  const start = sealed.lastIndexOf(":") + 1;
  const damaged =
    sealed.slice(0, start) +
    (sealed[start] === "A" ? "B" : "A") +
    sealed.slice(start + 1);
  for (const raw of [damaged, backup]) {
    localStorage.setItem(ledgerKey, raw);
    await expect(unlockVault(password, parseStore)).rejects.toThrow();
    expect(hasVault()).toBe(false);
    expect(() => save(initial())).toThrow();
    expect(onDisk()).toBe(raw);
  }
});

test("rapid writes and sidecar removal survive a single flush and reopen", async () => {
  await enable();
  const book = load();
  for (let i = 1; i <= 20; i++) {
    book.Personal.ledger.opening = BigInt(i);
    save(book);
  }
  clearChats(scope);
  privateStorage.setItem(report, "updated quote");
  expect(unsavedVault()).toBe(true);
  await flushVault();
  expect(unsavedVault()).toBe(false);
  await reopen();
  expect(load().Personal.ledger.opening).toBe(20n);
  expect(loadChat(scope)).toEqual([]);
  expect(loadReviews()).toHaveLength(1);
  expect(privateStorage.getItem(report)).toBe("updated quote");
  expect(localStorage.getItem(report)).toBeNull();
});

test("a failed autosave keeps the last good ciphertext and the dirty draft for retry", async () => {
  await enable();
  const before = onDisk();
  const failed = vi.fn();
  window.addEventListener(vaultSaveError, failed);
  full = true;
  save(initial());
  await expect(flushVault()).rejects.toMatchObject({
    name: "QuotaExceededError",
  });
  expect(failed).toHaveBeenCalledOnce();
  expect(onDisk()).toBe(before);
  expect(unsavedVault()).toBe(true);
  expect(load()).toEqual(initial());
  full = false;
  await flushVault();
  expect(unsavedVault()).toBe(false);
  await reopen();
  expect(load()).toEqual(initial());
});

test("a full device can lock without storing edits in the clear or losing the in-memory draft", async () => {
  await enable();
  const disk = onDisk();
  const updated = { ...initial(), current: "Household" as const };
  full = true;
  save(updated);
  const draft = await lockVault();
  expect(draft).toBeDefined();
  expect(JSON.stringify(draft)).not.toContain("Household");
  expect(onDisk()).toBe(disk);
  expect(hasVault()).toBe(false);
  expect(() => load()).toThrow();
  await expect(unlockVault("wrong", parseStore, draft)).rejects.toThrow();
  await unlockVault(password, parseStore, draft);
  expect(load().current).toBe("Household");
  expect(unsavedVault()).toBe(true);
  full = false;
  await flushVault();
  expect(await lockVault()).toBeUndefined();
  await reopen();
  expect(load().current).toBe("Household");
});

test("an in-flight save cannot overwrite another editor's newer envelope", async () => {
  await enable();
  const prior = onDisk();
  privateStorage.removeItem(chat);
  await flushVault();
  const latest = onDisk();
  localStorage.setItem(ledgerKey, prior);
  await reopen();
  save(initial());
  localStorage.setItem(ledgerKey, latest);
  await expect(flushVault()).rejects.toThrow();
  expect(unsavedVault()).toBe(true);
  expect(onDisk()).toBe(latest);
  await reopen();
  expect(load()).toEqual(original);
  expect(loadChat(scope)).toEqual([]);
});

test("failed phone writes and restores never replace the open book or clear history", async () => {
  await enable();
  const before = onDisk();
  const replacement = serializeStore(initial());
  full = true;
  for (const restore of [false, true]) {
    await expect(stageVaultLedger(replacement, restore)).rejects.toMatchObject({
      name: "QuotaExceededError",
    });
    expect(load()).toEqual(original);
    expect(loadChat(scope)).toHaveLength(1);
    expect(loadReviews()).toHaveLength(1);
    expect(onDisk()).toBe(before);
    expect(unsavedVault()).toBe(false);
  }
  full = false;
  await stageVaultLedger(replacement, false);
  await reopen();
  expect(load()).toEqual(initial());
  expect(loadChat(scope)).toHaveLength(1);
  expect(loadReviews()).toHaveLength(1);
  await stageVaultLedger(serializeStore(original), true);
  await reopen();
  expect(load()).toEqual(original);
  expect(loadChat(scope)).toHaveLength(0);
  expect(loadReviews()).toHaveLength(0);
  expect(privateStorage.getItem(report)).toBe(quote);
});

test("rotation is atomic and existing encrypted backups retain their original password", async () => {
  await enable();
  const before = onDisk();
  const first = await encryptBackup(backupText(original));
  await expect(changeVaultPassword("wrong", next)).rejects.toThrow();
  full = true;
  await expect(changeVaultPassword(password, next)).rejects.toMatchObject({
    name: "QuotaExceededError",
  });
  expect(onDisk()).toBe(before);
  full = false;
  await changeVaultPassword(password, next);
  expect(onDisk()).not.toBe(before);
  const second = await encryptBackup(backupText(original));
  expect(isVault(first) && isVault(second)).toBe(true);
  await expect(reopen()).rejects.toThrow();
  await reopen(next);
  expect(load()).toEqual(original);
  expect(loadChat(scope)).toHaveLength(1);
  for (const [file, pass] of [
    [first, password],
    [second, next],
  ]) {
    const { plaintext } = await openVault(file, pass);
    expect(readBackup(plaintext)?.activeWorkspace?.name).toBe("Private studio");
  }
});
