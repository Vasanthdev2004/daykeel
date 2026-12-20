// Display helpers for model lists. Names, groups and vendors are labels only:
// every request still sends the exact model ID the user picked.
import {
  apiIds,
  cliIds,
  isCli,
  providers,
  validModel,
  type CliId,
  type ModelInfo,
  type Provider,
  type ProviderState,
} from "./providers";

export const vendorNames = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  meta: "Meta",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  xai: "xAI",
  qwen: "Qwen",
  moonshot: "Moonshot AI",
  zai: "Z.ai",
  minimax: "MiniMax",
  nvidia: "NVIDIA",
  xiaomi: "Xiaomi",
  perplexity: "Perplexity",
} as const;
export type Vendor = keyof typeof vendorNames;

// Order matters: a distilled or tuned model names its maker before the base
// it came from, and "llama" must not match inside "ollama".
const vendorPatterns: [RegExp, Vendor][] = [
  [/(^|\/)(openai|~openai)\/|^gpt|gpt-oss|^o\d|chatgpt/, "openai"],
  [/anthropic|claude/, "anthropic"],
  [/google|gemini|gemma/, "google"],
  [/deepseek/, "deepseek"],
  [/nvidia|nemotron/, "nvidia"],
  [/mistral|codestral|devstral|magistral|ministral|pixtral|voxtral/, "mistral"],
  [/x-ai|(^|\/)xai\/|grok/, "xai"],
  [/qwen|qwq|alibaba/, "qwen"],
  [/moonshot|kimi/, "moonshot"],
  [/z-ai|(^|\/)zai\/|glm|zhipu/, "zai"],
  [/minimax/, "minimax"],
  [/xiaomi|mimo/, "xiaomi"],
  [/perplexity|sonar/, "perplexity"],
  [/meta-llama|(^|\/)meta\/|(^|[^o])llama|muse-spark/, "meta"],
];

export function vendorOf(...hints: (string | undefined)[]): Vendor | undefined {
  const text = hints.filter(Boolean).join(" ").toLowerCase();
  return vendorPatterns.find(([pattern]) => pattern.test(text))?.[1];
}

export function isVendor(value: unknown): value is Vendor {
  return typeof value === "string" && Object.hasOwn(vendorNames, value);
}

// Provider data is untrusted. Keep one short line of printable text.
export function cleanText(value: unknown, max = 160) {
  if (typeof value !== "string") return undefined;
  const text = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return undefined;
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

// OpenRouter prefixes names with the maker, as in "Anthropic: Claude Opus".
// The row icon already shows the maker. Adapted from
// packages/provider-core/src/modelShortName.ts @ c4905e1 (MIT, see LICENSE.shell).
const vendorPrefix = /^[A-Z][\w.&\- ]{0,24}: (?=\S)/;
export function cleanName(value: unknown) {
  const name = cleanText(value, 80);
  return name?.replace(vendorPrefix, "") || undefined;
}

const comparable = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");
/** True when a name only restyles its ID, as "GPT-6.1 Terra" does. */
export function sameAsId(name: string, id: string) {
  const tail = id.slice(id.lastIndexOf("/") + 1).replace(/^models\//, "");
  return comparable(name) === comparable(tail);
}

/** Known metadata for an ID or one of its aliases, from the bundled lists. */
export function presetModel(provider: Provider, id: string): ModelInfo {
  const preset = providers[provider].presets.find(
    (m) => m.id === id || m.aliases?.includes(id),
  );
  if (!preset) return { id };
  // An alias keeps its own ID. It shows the model it currently selects.
  return preset.id === id ? preset : { ...preset, id, aliases: undefined };
}

/** The name, else the exact ID. Settings shows this beside the ID. */
export function modelName(info: ModelInfo) {
  if (info.name) return info.name;
  // Show the model, not the route. Gemini lists IDs as "models/…".
  return info.id.replace(/^models\//, "");
}

// Bundled names by bare ID, for lists that report IDs only. API names come
// first because they include the family, as in "Claude Opus 5.5".
const knownNames = new Map<string, string>();
for (const id of [...apiIds, ...cliIds])
  for (const m of providers[id].presets)
    if (m.name && !knownNames.has(m.id.slice(m.id.lastIndexOf("/") + 1)))
      knownNames.set(m.id.slice(m.id.lastIndexOf("/") + 1), m.name);

/** Connections that serve many makers' models under "maker/model" IDs. */
export const sharedProvider = (provider: Provider) =>
  provider === "opencode" || provider === "openrouter" || provider === "groq";

// Words a plain title case would get wrong.
const wordCase: Record<string, string> = {
  ai: "AI",
  deepseek: "DeepSeek",
  glm: "GLM",
  gpt: "GPT",
  minimax: "MiniMax",
  mimo: "MiMo",
  nvidia: "NVIDIA",
  openai: "OpenAI",
  oss: "OSS",
  tee: "TEE",
  vl: "VL",
  xai: "xAI",
};
function word(value: string) {
  const lower = value.toLowerCase();
  if (wordCase[lower]) return wordCase[lower];
  // Sizes such as 120b and a3b read as 120B and A3B.
  if (/^[a-z]?\d+(\.\d+)?[bkmt]$/.test(lower)) return lower.toUpperCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
/** A readable name for an unnamed ID: `glm-5.3:free` reads "GLM 5.3 (free)". */
export function readableId(id: string) {
  const tail = id.slice(id.lastIndexOf("/") + 1);
  const colon = tail.lastIndexOf(":");
  const base = colon > 0 ? tail.slice(0, colon) : tail;
  const tag = colon > 0 ? tail.slice(colon + 1) : "";
  const words = base
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map(word);
  // Ollama tags are sizes or versions. OpenRouter tags name a variant.
  if (tag)
    words.push(/^\d/.test(tag) ? word(tag) : `(${wordCase[tag] ?? tag})`);
  return words.join(" ") || tail;
}

/** Picker label. A shared connection's row icon already shows the maker. */
export function displayName(provider: Provider, info: ModelInfo) {
  if (info.name) return info.name;
  const id = modelName(info);
  const tail = id.slice(id.lastIndexOf("/") + 1);
  return (
    knownNames.get(tail) ?? (sharedProvider(provider) ? readableId(tail) : id)
  );
}

// A variant such as `x:free`, `x:tee` or the dated snapshot `x-1214` of a
// model that is listed too. Only a listed base makes an ID a variant.
const variantSuffixes = [/:[\w.-]+$/, /-(\d{4}|\d{8}|\d{4}-\d{2}-\d{2})$/];
/** The listed model a variant ID derives from, if any. */
export function variantBase(id: string, ids: ReadonlySet<string>) {
  for (const suffix of variantSuffixes) {
    const base = id.replace(suffix, "");
    if (base !== id && ids.has(base)) return base;
  }
  return undefined;
}
/** Words without digits, as models.dev names families: gpt-6.3-astra is gpt-astra. */
export function familyOf(id: string) {
  return id
    .slice(id.lastIndexOf("/") + 1)
    .replace(/:[^:]*$/, "")
    .toLowerCase()
    .split(/[-_.\s]+/)
    .filter((part) => part && !/\d/.test(part))
    .join("-");
}

/** Short label for the composer when only the ID is known. */
export function modelLabel(
  provider: Provider,
  id: string,
  catalog?: ModelInfo[],
) {
  const known =
    catalog?.find((m) => m.id === id) ??
    catalog
      ?.filter((m) => m.aliases?.includes(id))
      .map((m) => ({ ...m, id }))[0] ??
    presetModel(provider, id);
  return displayName(provider, known);
}

/** The active model's name from the cached lists or the bundled presets. */
export function activeModelLabel(
  state: ProviderState,
  cliCatalogs?: Partial<Record<CliId, ModelInfo[]>>,
) {
  const { provider, model } = state.active;
  return modelLabel(
    provider,
    model,
    isCli(provider) ? cliCatalogs?.[provider] : state.catalogs?.[provider],
  );
}

/** Validates a cached or reported list before it reaches the UI. */
export function sanitizeCatalog(value: unknown, limit = 1000): ModelInfo[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  for (const item of value) {
    if (models.length >= limit) break;
    const id = item?.id;
    if (typeof id !== "string" || !validModel(id) || seen.has(id)) continue;
    seen.add(id);
    const name = cleanText(item.name, 80);
    const description = cleanText(item.description);
    const group = cleanText(item.group, 60);
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.filter(
          (a: unknown): a is string => typeof a === "string" && validModel(a),
        )
      : [];
    models.push({
      id,
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      ...(isVendor(item.vendor) ? { vendor: item.vendor } : {}),
      ...(group ? { group } : {}),
      ...(aliases.length ? { aliases: aliases.slice(0, 4) } : {}),
      ...(item.legacy === true ? { legacy: true } : {}),
    });
  }
  return models;
}
