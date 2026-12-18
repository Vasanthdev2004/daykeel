import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import {
  apiIds,
  providers,
  type ApiId,
  type ProviderState,
  type Selection,
} from "../lib/providers";

type Profile = {
  keys: Partial<Record<ApiId, string>>;
  models: ProviderState["models"];
  active: Selection;
};
export const cookieName = "what-if-provider-v1";
const envNames: Record<ApiId, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  google: "GEMINI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  xai: "XAI_API_KEY",
};
export function defaultSelection(models: Profile["models"]): Selection {
  return {
    provider: "codex",
    model: models.codex ?? providers.codex.models[0],
  };
}

export function defaultProfile(): Profile {
  const models = {
    openai: process.env.OPENAI_MODEL?.trim() || providers.openai.models[0],
  };
  return {
    keys: {},
    models,
    active: defaultSelection(models),
  };
}
export function apiKey(profile: Profile, id: ApiId) {
  return profile.keys[id] || process.env[envNames[id]]?.trim();
}

export function publicState(profile: Profile, local: boolean): ProviderState {
  const keys: ProviderState["keys"] = {};
  if (local)
    for (const id of apiIds) {
      if (profile.keys[id]) keys[id] = "saved";
      else if (apiKey(profile, id)) keys[id] = "environment";
    }
  return {
    active: profile.active,
    models: profile.models,
    keys,
    local,
    terminal: local && process.platform === "win32",
  };
}

export function localHost(host: string | null) {
  return !!host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(host);
}
// Local credentials and CLI execution are only available to the loopback UI.
export function desktopAccess(headers: Pick<Headers, "get">) {
  const secret = process.env.WHAT_IF_LAUNCH_TOKEN;
  if (!secret) return true;
  const supplied = headers.get("x-what-if-launch") ?? "";
  return (
    /^[a-f0-9]{64}$/.test(secret) &&
    /^[a-f0-9]{64}$/.test(supplied) &&
    timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))
  );
}
export function localRequest(request: Request) {
  if (!desktopAccess(request.headers)) return false;
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (
    !host ||
    !localHost(host) ||
    !origin ||
    !["http://" + host, "https://" + host].includes(origin)
  )
    return false;
  if (request.headers.get("x-what-if") !== "1") return false;
  const site = request.headers.get("sec-fetch-site");
  const forwarded = request.headers.get("x-forwarded-host");
  return (
    (!site || site === "same-origin") && (!forwarded || forwarded === host)
  );
}
export function readToken(request: Request) {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
}
function directory() {
  return join(
    process.env.WHAT_IF_DATA_DIR || join(homedir(), ".what-if"),
    "providers",
  );
}
function file(token: string) {
  return join(
    directory(),
    createHash("sha256").update(token).digest("hex") + ".bin",
  );
}
// Only the random per-browser decryption key is kept in an HttpOnly cookie.
// The disk record holds a fresh nonce, the GCM tag and the encrypted profile.
export async function loadProfile(token?: string): Promise<Profile> {
  if (!token || !/^[\da-f]{64}$/.test(token)) return defaultProfile();
  let record: Buffer;
  try {
    record = await readFile(file(token));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return defaultProfile();
    throw error;
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(token, "hex"),
    record.subarray(0, 12),
  );
  decipher.setAuthTag(record.subarray(12, 28));
  const saved = JSON.parse(
    Buffer.concat([
      decipher.update(record.subarray(28)),
      decipher.final(),
    ]).toString("utf8"),
  );
  // Older profiles can still have the retired scripted provider selected.
  if (saved.active.provider === "offline")
    saved.active = defaultSelection(saved.models);
  return saved;
}
export async function saveProfile(profile: Profile, current?: string) {
  const token =
    current && /^[\da-f]{64}$/.test(current)
      ? current
      : randomBytes(32).toString("hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(token, "hex"), iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(profile)),
    cipher.final(),
  ]);
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const path = file(token);
  const temp = path + "." + randomBytes(8).toString("hex");
  await writeFile(temp, Buffer.concat([iv, cipher.getAuthTag(), body]), {
    mode: 0o600,
    flag: "wx",
  });
  await rename(temp, path);
  return token;
}
