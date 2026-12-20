import {
  createVaultKey,
  isVault,
  openVault,
  sealVault,
  type VaultKey,
} from "./vault-crypto";

// One atomic localStorage replacement covers the ledger, including parked
// workspaces, and the private records historically stored in separate keys.
export const ledgerKey = "what-if.demo.v1";
export const chatPrefix = "daykeel.chat.v1.";
export const reviewsKey = "daykeel.agent-reviews.v1";
export const reportPrefix = "what-if.personal-report.v1.";
const companion = (name: string) =>
  name.startsWith(chatPrefix) ||
  name === reviewsKey ||
  name.startsWith(reportPrefix);
type Records = Map<string, string>;
type Session = {
  key: VaultKey;
  records: Records;
  raw: string;
  dirty: boolean;
  pending?: Promise<void>;
};

let session: Session | undefined;
let generation = 0;
export const vaultSaveError = "daykeel:vault-save-error";
export const hasVault = () => !!session;
export const unsavedVault = () => !!(session?.dirty || session?.pending);
export const forgetVault = () => {
  generation++;
  session = undefined;
};
export const lockedVault = () => isVault(localStorage.getItem(ledgerKey) ?? "");

function checkPlain() {
  // Never let stale effects, old imports or a late phone write bypass the gate.
  if (lockedVault()) throw new Error("Unlock the vault first.");
}

function snapshot(records: Records) {
  return JSON.stringify({
    format: "daykeel-device",
    version: 1,
    records: Object.fromEntries(records),
  });
}

function readSnapshot(plaintext: string): Records {
  const value = JSON.parse(plaintext);
  if (
    value?.format !== "daykeel-device" ||
    value.version !== 1 ||
    !value.records ||
    typeof value.records[ledgerKey] !== "string" ||
    Object.entries(value.records).some(
      ([name, data]) =>
        (name !== ledgerKey && !companion(name)) || typeof data !== "string",
    )
  )
    throw new Error("Invalid vault.");
  return new Map(Object.entries(value.records));
}

function plainRecords() {
  const entries: Records = new Map();
  const ledger = localStorage.getItem(ledgerKey);
  if (!ledger || isVault(ledger)) throw new Error("No readable ledger.");
  entries.set(ledgerKey, ledger);
  for (const key of Object.keys(localStorage).filter(companion).sort()) {
    const value = localStorage.getItem(key);
    if (value !== null) entries.set(key, value);
  }
  return entries;
}

function removeOriginals() {
  for (const key of Object.keys(localStorage).filter(companion))
    localStorage.removeItem(key);
}

export async function enableVault(
  password: string,
  validate: (ledger: string) => void,
) {
  if (session) throw new Error("Vault already enabled.");
  const started = generation;
  const key = await createVaultKey(password);
  const records = plainRecords();
  validate(records.get(ledgerKey)!);
  const before = snapshot(records);
  const raw = await sealVault(before, key);
  // Encryption yields. Do not overwrite a background rate refresh or chat.
  if (started !== generation || session || snapshot(plainRecords()) !== before)
    throw new Error("Ledger changed.");
  localStorage.setItem(ledgerKey, raw);
  session = { key, raw, records, dirty: false };
  // The encrypted entry is authoritative even if the window closes during cleanup.
  removeOriginals();
}

export async function unlockVault(
  password: string,
  validate: (ledger: string) => void,
  draft?: LockedDraft,
) {
  const started = generation;
  const raw = draft?.original ?? localStorage.getItem(ledgerKey);
  if (!raw || session) throw new Error("Vault unavailable.");
  const { plaintext, key } = await openVault(draft?.sealed ?? raw, password);
  const records = readSnapshot(plaintext);
  validate(records.get(ledgerKey)!);
  if (
    started !== generation ||
    session ||
    (!draft && localStorage.getItem(ledgerKey) !== raw)
  )
    throw new Error("Vault changed.");
  if (!draft) removeOriginals();
  session = { key, raw, records, dirty: !!draft };
}

// Keep an unsaved draft only as ciphertext in this tab. Unlocking still
// requires the password. A retry must never replace a newer on-disk vault.
export type LockedDraft = { original: string; sealed: string };
export async function lockVault(): Promise<LockedDraft | undefined> {
  const s = session;
  if (!s) throw new Error("Vault already locked.");
  let draft: LockedDraft | undefined;
  try {
    await flushVault();
  } catch {
    const text = snapshot(s.records);
    const sealed = await sealVault(text, s.key);
    if (text !== snapshot(s.records)) throw new Error("Vault changed.");
    draft = { original: s.raw, sealed };
  }
  if (s !== session || s.pending || (s.dirty && !draft))
    throw new Error("Vault changed.");
  forgetVault();
  return draft;
}

function checkCurrent(s: Session) {
  if (s !== session || localStorage.getItem(ledgerKey) !== s.raw)
    throw new Error("Vault changed.");
}

function commit(s: Session, raw: string) {
  checkCurrent(s);
  localStorage.setItem(ledgerKey, raw);
  s.raw = raw;
}

// Never race two encryptions against the same key in storage. Coalesce
// rapid slider changes and let lock, paired writes and restore await durability.
export function flushVault(): Promise<void> {
  const s = session;
  if (!s) return Promise.resolve();
  if (s.pending) return s.pending;
  if (!s.dirty) return Promise.resolve();
  const run = async () => {
    try {
      while (s.dirty) {
        s.dirty = false;
        const raw = await sealVault(snapshot(s.records), s.key);
        commit(s, raw);
      }
    } catch (error) {
      s.dirty = true;
      if (session === s && typeof window !== "undefined")
        window.dispatchEvent(new Event(vaultSaveError));
      throw error;
    } finally {
      s.pending = undefined;
    }
  };
  s.pending = run();
  return s.pending;
}

function changed(s: Session) {
  s.dirty = true;
  void flushVault().catch(() => {
    /* surfaced by vaultSaveError */
  });
}

export const privateStorage = {
  getItem(name: string) {
    if (name !== ledgerKey && !companion(name))
      return localStorage.getItem(name);
    if (session) return session.records.get(name) ?? null;
    checkPlain();
    return localStorage.getItem(name);
  },
  setItem(name: string, value: string) {
    if (name !== ledgerKey && !companion(name))
      return localStorage.setItem(name, value);
    if (!session) {
      checkPlain();
      return localStorage.setItem(name, value);
    }
    if (session.records.get(name) === value) return;
    session.records.set(name, value);
    changed(session);
  },
  removeItem(name: string) {
    if (name !== ledgerKey && !companion(name))
      return localStorage.removeItem(name);
    if (name === ledgerKey) throw new Error("Replace the ledger instead.");
    if (!session) {
      checkPlain();
      return localStorage.removeItem(name);
    }
    if (session.records.delete(name)) changed(session);
  },
  keys() {
    if (session) return [...session.records.keys()];
    checkPlain();
    return Object.keys(localStorage);
  },
};

// Explicit replacements must not update the open workspace or acknowledge a
// linked writer until storage succeeds. Restores invalidate the old history.
export async function stageVaultLedger(ledger: string, restore: boolean) {
  const s = session;
  if (!s) throw new Error("Vault locked.");
  await flushVault();
  const records = new Map(s.records);
  records.set(ledgerKey, ledger);
  if (restore)
    for (const name of records.keys())
      if (name.startsWith(chatPrefix) || name === reviewsKey)
        records.delete(name);
  const previous = s.raw;
  const raw = await sealVault(snapshot(records), s.key);
  if (previous !== s.raw || s.pending) throw new Error("Vault changed.");
  commit(s, raw);
  s.records = records;
}

export async function changeVaultPassword(current: string, next: string) {
  const s = session;
  if (!s) throw new Error("Vault locked.");
  await openVault(s.raw, current);
  const key = await createVaultKey(next);
  await flushVault();
  const previous = s.raw;
  const raw = await sealVault(snapshot(s.records), key);
  if (previous !== s.raw || s.pending) throw new Error("Vault changed.");
  commit(s, raw);
  s.key = key;
}

export async function encryptBackup(plaintext: string) {
  if (!session) throw new Error("Vault locked.");
  return sealVault(plaintext, session.key);
}
