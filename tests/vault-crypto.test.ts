import { expect, test, vi } from "vitest";
import {
  createVaultKey,
  isVault,
  openVault,
  sealVault,
  vaultAvailable,
} from "../src/lib/vault-crypto";

// Fixed Web Crypto interoperability fixture, generated independently with
// salt bytes 0..15, IV bytes 16..27 and the entire header as additionalData.
const sample =
  "daykeel-vault:1:PBKDF2-SHA256:600000:AES-256-GCM:" +
  "AAECAwQFBgcICQoLDA0ODw==:EBESExQVFhcYGRob:" +
  "aJOUTkRInZIRghmY5fSpxRyryv7aB4zl5VenKZFZSrzxMQ==";
const password = "test password";

test("the v1 fixture unlocks with a nonextractable key and can be saved again", async () => {
  expect(vaultAvailable()).toBe(true);
  const { plaintext, key } = await openVault(sample, password);
  expect(plaintext).toBe('{"balance":"123n"}');
  expect(key.key.extractable).toBe(false);
  expect(key.key.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  expect(key.key.usages).toEqual(["encrypt", "decrypt"]);
  expect(Object.isFrozen(key)).toBe(true);
  expect(JSON.stringify(key)).not.toContain(password);
  const saved = await sealVault("", key);
  expect(saved.split(":")[5]).toBe(key.salt);
  expect((await openVault(saved, password)).plaintext).toBe("");
});

test("each setup has its own salt and simultaneous saves have fresh IVs", async () => {
  const key = await createVaultKey(password);
  expect(atob(key.salt)).toHaveLength(16);
  expect((await createVaultKey(password)).salt).not.toBe(key.salt);
  const saves = await Promise.all(
    Array.from({ length: 8 }, () => sealVault("Confidential receipt", key)),
  );
  const ivs = saves.map((raw) => {
    expect(isVault(raw)).toBe(true);
    expect(raw).not.toContain("Confidential receipt");
    const iv = atob(raw.split(":")[6]);
    expect(iv).toHaveLength(12);
    return iv;
  });
  expect(new Set(ivs).size).toBe(saves.length);
});

test("large UTF-8 vaults preserve the leading BOM, nulls and non-ASCII passwords", async () => {
  const phrase = "  Café ☕ · குடும்பம்  ";
  const data = "\uFEFF\0" + "₹123 家 🧭 \n".repeat(120000);
  const key = await createVaultKey(phrase);
  const raw = await sealVault(data, key);
  expect((await openVault(raw, phrase)).plaintext).toBe(data);
  await expect(openVault(raw, phrase.trim())).rejects.toThrow();
  await expect(sealVault("\ud800", key)).rejects.toThrow();
  await expect(createVaultKey("\udfff")).rejects.toThrow();
  await expect(createVaultKey("")).rejects.toThrow();
});

test("incorrect credentials and damaged salt, IV, data or tag never return plaintext", async () => {
  await expect(openVault(sample, "incorrect")).rejects.toThrow();
  for (const raw of [
    sample.replace("AAEC", "BAEC"),
    sample.replace("EBES", "FBES"),
    sample.replace("aJOU", "bJOU"),
    sample.replace("MQ==", "NQ=="),
  ]) {
    expect(isVault(raw)).toBe(true);
    await expect(openVault(raw, password)).rejects.toThrow();
  }
});

test("damaged envelopes remain detectable and malformed encodings or metadata fail closed", async () => {
  for (const raw of [
    "daykeel-vault:",
    " " + sample,
    sample.replace(":1:", ":2:"),
    sample.replace("SHA256", "SHA1"),
    sample.replace("600000", "1"),
    sample.replace("AES-256-GCM", "AES-128-GCM"),
    sample.replace("AAEC", ""),
    sample.replace("EBES", ""),
    sample.replace("aJOU", "aJ OU"),
    sample.replace("MQ==", "MR=="),
    sample.slice(0, -2),
    sample.slice(0, -40),
    sample + ":extra",
  ]) {
    expect(isVault(raw)).toBe(true);
    await expect(openVault(raw, password)).rejects.toThrow();
  }
  for (const raw of ["", '{"name":"daykeel-vault"}']) {
    expect(isVault(raw)).toBe(false);
    await expect(openVault(raw, password)).rejects.toThrow();
  }
});

test("without Web Crypto no operation falls back to plaintext", async () => {
  const key = await createVaultKey(password);
  try {
    vi.stubGlobal("crypto", undefined);
    expect(vaultAvailable()).toBe(false);
    expect(isVault(sample)).toBe(true);
    await expect(openVault(sample, password)).rejects.toThrow();
    await expect(createVaultKey(password)).rejects.toThrow();
    await expect(sealVault("private", key)).rejects.toThrow();
  } finally {
    vi.unstubAllGlobals();
  }
});
