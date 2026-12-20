// A version fixes all parameters. Never take the work factor or algorithm
// from a file or local storage. The complete header is authenticated by GCM.
const iterations = 600_000;
const prefix = `daykeel-vault:1:PBKDF2-SHA256:${iterations}:AES-256-GCM:`;
const saltSize = 16;
const ivSize = 12;
const tagSize = 16;

export type VaultKey = Readonly<{ key: CryptoKey; salt: string }>;

// Detection deliberately survives damaged data, new versions and devices
// without Web Crypto. Only openVault can authenticate an envelope.
export function isVault(raw: string): boolean {
  return /^\s*daykeel-vault\b/.test(raw);
}

export function vaultAvailable(): boolean {
  const subtle = globalThis.crypto?.subtle;
  return (
    typeof globalThis.crypto?.getRandomValues === "function" &&
    typeof subtle?.importKey === "function" &&
    typeof subtle.deriveKey === "function" &&
    typeof subtle.encrypt === "function" &&
    typeof subtle.decrypt === "function" &&
    typeof TextEncoder === "function" &&
    typeof TextDecoder === "function" &&
    typeof btoa === "function" &&
    typeof atob === "function"
  );
}

function requireCrypto() {
  if (!vaultAvailable()) throw Error("Web Crypto is unavailable.");
  return globalThis.crypto;
}

function utf8(value: string) {
  // TextEncoder would silently map unpaired surrogates to U+FFFD.
  if (typeof value !== "string" || /[\uD800-\uDFFF]/u.test(value))
    throw Error("Invalid Unicode text.");
  return new TextEncoder().encode(value);
}

function base64(bytes: Uint8Array) {
  // Stay below WebView argument limits. A multiple of three ensures only
  // the final chunk needs padding.
  const size = 3 * 4096;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += size)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + size))));
  return parts.join("");
}

function decode(text: string) {
  const binary = atob(text);
  // atob also accepts whitespace, missing padding and noncanonical pad bits.
  if (btoa(binary) !== text) throw Error("Invalid vault encoding.");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<VaultKey> {
  if (!password) throw Error("Enter a password.");
  const { subtle } = requireCrypto();
  const bytes = utf8(password);
  try {
    const material = await subtle.importKey("raw", bytes, "PBKDF2", false, [
      "deriveKey",
    ]);
    const key = await subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    return Object.freeze({ key, salt: base64(salt) });
  } finally {
    bytes.fill(0);
  }
}

export async function createVaultKey(password: string): Promise<VaultKey> {
  return derive(
    password,
    requireCrypto().getRandomValues(new Uint8Array(saltSize)),
  );
}

function parameters(salt: string, iv: Uint8Array<ArrayBuffer>) {
  const header = prefix + salt + ":" + base64(iv) + ":";
  return {
    header,
    algorithm: {
      name: "AES-GCM",
      iv,
      additionalData: utf8(header),
      tagLength: tagSize * 8,
    },
  };
}

export async function sealVault(
  plaintext: string,
  key: VaultKey,
): Promise<string> {
  const crypto = requireCrypto();
  const iv = crypto.getRandomValues(new Uint8Array(ivSize));
  const { header, algorithm } = parameters(key.salt, iv);
  const sealed = await crypto.subtle.encrypt(
    algorithm,
    key.key,
    utf8(plaintext),
  );
  return header + base64(new Uint8Array(sealed));
}

export async function openVault(
  raw: string,
  password: string,
): Promise<{ plaintext: string; key: VaultKey }> {
  const crypto = requireCrypto();
  try {
    if (!raw.startsWith(prefix)) throw Error();
    const fields = raw.slice(prefix.length).split(":", 4);
    if (fields.length !== 3) throw Error();
    const [salt, iv, sealed] = fields.map(decode);
    if (
      salt.length !== saltSize ||
      iv.length !== ivSize ||
      sealed.length < tagSize
    )
      throw Error();
    const key = await derive(password, salt);
    const { algorithm } = parameters(key.salt, iv);
    const clear = await crypto.subtle.decrypt(algorithm, key.key, sealed);
    const plaintext = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(clear);
    return { plaintext, key };
  } catch {
    throw Error("Incorrect password or damaged vault.");
  }
}
