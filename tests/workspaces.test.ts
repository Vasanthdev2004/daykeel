import { expect, test } from "vitest";
import {
  accountId,
  accounts,
  addAccount,
  selectAccount,
} from "../src/lib/accounts";
import { checkpoint } from "../src/lib/history";
import { backupText, readBackup } from "../src/lib/library";
import { createTransfer, settleTransfer } from "../src/lib/reconcile";
import {
  duplicate,
  initial,
  parseStore,
  serializeStore,
  type Store,
} from "../src/lib/tools";
import {
  allWorkspaceAccounts,
  createWorkspace,
  isCustomWorkspace,
  renameWorkspace,
  selectWorkspace,
  workspaceId,
  workspaceName,
  workspaceNameError,
  workspaceOptions,
} from "../src/lib/workspaces";

const input = {
  name: " Side project ",
  currency: "INR",
  opening: 12345n,
  reserve: 900n,
};
const reload = (store: Store) => parseStore(serializeStore(store));

test("creation keeps legacy data intact, with no sample cash, templates or extra accounts", () => {
  const previous = addAccount(initial(), { ...input, name: "Travel" })!;
  previous.templates = [
    { name: "Private", personal: true, code: previous.Personal.tools[0].code },
  ];
  const before = reload(previous);
  const created = createWorkspace(previous, input)!;
  expect(previous).toEqual(before);
  expect(isCustomWorkspace(created)).toBe(true);
  expect(workspaceName(created)).toBe("Side project");
  expect(accounts(created)).toHaveLength(1);
  expect(created.templates).toBeUndefined();
  expect(created.Personal.ledger).toMatchObject({
    space: "Personal",
    accountCurrency: "INR",
    opening: 12345n,
    reserve: 900n,
    transactions: [],
  });
  expect(created.Personal.tools.every((t) => !!t.plan.personal)).toBe(true);
  expect(created.Studio).toEqual(previous.Studio);
  expect(created.Household).toEqual(previous.Household);
  const key = workspaceId(created);
  expect(key).not.toEqual(accountId(created.Personal));
  const sample = selectWorkspace(reload(created), "Household");
  expect(workspaceName(sample)).toBe("Household");
  expect(isCustomWorkspace(sample)).toBe(false);
  expect(sample.Personal).toEqual(previous.Personal);
  expect(sample.otherAccounts).toEqual(previous.otherAccounts);
  expect(sample.templates).toEqual(previous.templates);
  expect(workspaceId(selectWorkspace(sample, "Personal"))).toBe("Personal");
  expect(selectWorkspace(sample, "unknown")).toBe(sample);
  expect(selectWorkspace(sample, key).Personal).toEqual(created.Personal);
});

test("balances, decision history, active account, templates and transfer legs stay in their own group", () => {
  const first = createWorkspace(initial(), input)!;
  const id = workspaceId(first);
  const main = accountId(first.Personal);
  const withSavings = addAccount(first, { ...input, name: "Savings" })!;
  const saved = createTransfer(withSavings, {
    to: main,
    sent: 1700n,
    debitDate: "2027-01-01",
    creditDate: "2027-01-02",
    status: "planned",
  })!;
  const transfer = saved.Personal.ledger.transactions[0].transferId!;
  saved.Personal = duplicate(
    saved.Personal,
    saved.Personal.tools[0],
    "Invoice plan",
  );
  const copied = saved.Personal.tools.at(-1)!;
  saved.Personal.tools[saved.Personal.tools.length - 1] = checkpoint(
    saved.Personal,
    copied,
    "saved",
    "Keep this",
  );
  saved.templates = [
    { personal: true, name: "Monthly", code: saved.Personal.tools[0].code },
  ];
  const second = createWorkspace(saved, { ...input, name: "Holiday" })!;
  expect(accounts(second)).toHaveLength(1);
  expect(second.Personal.tools.some((t) => t.name === "Invoice plan")).toBe(
    false,
  );
  expect(second.templates).toBeUndefined();
  expect(settleTransfer(second, transfer)).toBeNull();
  expect(selectAccount(second, main)).toBe(second);
  const all = allWorkspaceAccounts(second).map(accountId);
  expect(new Set(all).size).toBe(4);
  const back = selectWorkspace(reload(second), id);
  expect(accountId(back.Personal)).toBe(accountId(saved.Personal));
  expect(back.Personal.active).toBe(saved.Personal.active);
  expect(back.Personal.tools.at(-1)?.restores?.[0].label).toBe("Keep this");
  expect(back.templates).toEqual(saved.templates);
  expect(settleTransfer(back, transfer)).not.toBeNull();
  expect(workspaceOptions(back)).toEqual(workspaceOptions(second));
});

test("renaming preserves identity and rejects duplicate, reserved, missing or oversized names", () => {
  const original = initial();
  expect(renameWorkspace(original, "Rename sample")).toBeNull();
  expect(
    renameWorkspace(selectWorkspace(original, "Personal"), "Work"),
  ).toBeNull();
  const first = createWorkspace(original, input)!;
  const next = createWorkspace(first, { ...input, name: "Holidays" })!;
  const id = workspaceId(next);
  for (const name of [
    "  ",
    "x".repeat(43),
    "STUDIO",
    "household",
    " Personal ",
    "side PROJECT",
    "Side    project",
    "Ｓｔｕｄｉｏ",
  ]) {
    expect(workspaceNameError(next, name)).toBeTruthy();
    expect(createWorkspace(next, { ...input, name })).toBeNull();
    expect(renameWorkspace(next, name)).toBeNull();
  }
  expect(workspaceNameError(next, "HOLIDAYS", true)).toBeNull();
  expect(workspaceNameError(next, "HOLIDAYS")).toBeTruthy();
  const renamed = reload(renameWorkspace(next, " Road trip ")!);
  expect(workspaceName(renamed)).toBe("Road trip");
  expect(workspaceId(renamed)).toBe(id);
  expect(renamed.Personal).toEqual(next.Personal);
  expect(workspaceOptions(renamed).map((v) => v.label)).toEqual([
    "Studio",
    "Household",
    "Personal",
    "Road trip",
    "Side project",
  ]);
});

test("creation uses the same native amount bounds as a new account", () => {
  const book = initial();
  const bound = 10n ** 18n;
  for (const patch of [
    { reserve: -1n },
    { reserve: bound },
    { opening: bound },
    { opening: -bound },
    { currency: "XYZ" },
  ]) {
    expect(createWorkspace(book, { ...input, ...patch })).toBeNull();
  }
  expect(
    createWorkspace(book, { ...input, opening: -1n })?.Personal.ledger.opening,
  ).toBe(-1n);
});

test("backup disables refresh everywhere and rejects malformed or ambiguous inactive workspaces", () => {
  const first = createWorkspace(initial(), input)!;
  const second = createWorkspace(first, { ...input, name: "Holiday" })!;
  for (const w of allWorkspaceAccounts(second)) w.ledger.autoRates = true;
  const snapshot = backupText(second);
  const restored = readBackup(snapshot)!;
  expect(allWorkspaceAccounts(restored).every((w) => !w.ledger.autoRates)).toBe(
    true,
  );
  expect(allWorkspaceAccounts(second).every((w) => w.ledger.autoRates)).toBe(
    true,
  );
  expect(workspaceOptions(restored)).toEqual(workspaceOptions(second));
  expect(workspaceId(restored)).toBe(workspaceId(second));
  for (const corrupt of [
    (s: Store) => {
      s.current = "Studio";
    },
    (s: Store) => {
      s.otherWorkspaces!.shift();
    },
    (s: Store) => {
      s.otherWorkspaces![1].id = workspaceId(s);
    },
    (s: Store) => {
      s.otherWorkspaces![1].name = "holiday";
    },
    (s: Store) => {
      s.otherWorkspaces![1].Personal.ledger.accountId = accountId(s.Personal);
    },
    (s: Store) => {
      s.otherWorkspaces![1].Personal.active = "missing";
    },
  ]) {
    const invalid = structuredClone(second);
    corrupt(invalid);
    expect(readBackup(backupText(invalid))).toBeNull();
  }
});

test("backups apply the account limit to each workspace independently", () => {
  let book = createWorkspace(initial(), input)!;
  for (let n = 1; n < 8; n++) {
    book = addAccount(book, { ...input, name: "Account " + n })!;
  }
  const id = workspaceId(book);
  const sample = selectWorkspace(book, "Studio");
  const restored = readBackup(backupText(sample))!;
  expect(accounts(restored)).toHaveLength(1);
  expect(accounts(selectWorkspace(restored, id))).toHaveLength(8);
  const extra = structuredClone(book.Personal);
  extra.ledger.accountId = crypto.randomUUID();
  sample.otherWorkspaces![0].otherAccounts!.push(extra);
  expect(readBackup(backupText(sample))).toBeNull();
});

test("two isolated bank postings cannot pair across workspace boundaries", () => {
  const store = createWorkspace(initial(), input)!;
  const transferId = crypto.randomUUID();
  for (const [index, w] of allWorkspaceAccounts(store).entries()) {
    w.ledger.accountCurrency = "INR";
    w.ledger.transactions.push({
      id: "transfer",
      transferId,
      transferCandidate: true,
      label: "Transfer",
      source: "Bank",
      status: "settled",
      date: "2026-10-12",
      currency: "INR",
      amount: index ? -5000n : 5000n,
      kind: index ? "expense" : "income",
    });
  }
  expect(readBackup(backupText(store))).toBeNull();
  for (const w of allWorkspaceAccounts(reload(store))) {
    expect(w.ledger.transactions).toHaveLength(1);
    expect(w.ledger.transactions[0].transferId).toBeUndefined();
    expect(w.ledger.transactions[0].transferCandidate).toBe(true);
  }
});
