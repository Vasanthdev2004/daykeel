export const apiIds = [
  "openai",
  "anthropic",
  "google",
  "openrouter",
  "groq",
  "mistral",
  "deepseek",
  "xai",
] as const;
export const cliIds = ["codex", "claude", "opencode"] as const;
export const providerIds = [...cliIds, ...apiIds] as const;
export type Provider = (typeof providerIds)[number];
export type ApiId = (typeof apiIds)[number];
export type CliId = (typeof cliIds)[number];
export function isCli(id: Provider): id is CliId {
  return cliIds.some((entry) => entry === id);
}
/** Display metadata for one model ID. Only `id` is ever sent to a provider. */
export type ModelInfo = {
  id: string;
  name?: string;
  description?: string;
  /** Upstream maker for the row icon when one connection serves many. */
  vendor?: string;
  /** Connection that serves the model, such as OpenRouter inside OpenCode. */
  group?: string;
  /** Older IDs that select the same model, such as Claude Code's `opus`. */
  aliases?: string[];
  /** Older model, listed after current ones. */
  legacy?: boolean;
};
// Fallback lists for a fresh profile or a CLI that cannot report its own.
// Checked against each provider's model pages on 2026-12-18.
const presets: Record<Provider, ModelInfo[]> = {
  codex: [
    {
      id: "gpt-6.3-astra",
      name: "GPT-6.3-Astra",
      description: "Our most capable and intuitive model.",
    },
    {
      id: "gpt-6.2-sol",
      name: "GPT-6.2-Sol",
      description: "Fast, go-to model for coding and everyday work.",
    },
    {
      id: "gpt-6-luna",
      name: "GPT-6-Luna",
      description: "Fast and affordable model for easier tasks.",
    },
  ],
  claude: [
    {
      id: "claude-opus-5-5",
      name: "Opus 5.5",
      description: "For complex work and everyday tasks",
      aliases: ["opus"],
    },
    {
      id: "claude-fable-5-2",
      name: "Fable 5.2",
      description: "For your toughest challenges",
      aliases: ["fable"],
    },
    {
      id: "claude-sonnet-5-5",
      name: "Sonnet 5.5",
      description: "Most efficient for simpler tasks",
      aliases: ["sonnet"],
    },
    {
      id: "claude-haiku-5-5",
      name: "Haiku 5.5",
      description: "Fastest for quick answers",
      aliases: ["haiku"],
    },
  ],
  opencode: [],
  openai: [
    { id: "gpt-6.2-sol", name: "GPT-6.2-Sol" },
    { id: "gpt-6.3-astra", name: "GPT-6.3-Astra" },
    { id: "gpt-6-luna", name: "GPT-6-Luna" },
    { id: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
  ],
  anthropic: [
    { id: "claude-opus-5-5", name: "Claude Opus 5.5" },
    { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
    { id: "claude-fable-5-2", name: "Claude Fable 5.2" },
  ],
  google: [
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
    { id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
    { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite" },
  ],
  openrouter: [
    { id: "openrouter/auto", name: "Auto Router" },
    { id: "anthropic/claude-sonnet-5.5", name: "Claude Sonnet 5.5" },
    { id: "openai/gpt-6.2-sol", name: "GPT-6.2 Sol" },
    { id: "google/gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
  ],
  groq: [
    { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
    { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B" },
  ],
  mistral: [
    { id: "mistral-small-latest", name: "Mistral Small" },
    { id: "mistral-large-latest", name: "Mistral Large" },
  ],
  deepseek: [
    { id: "deepseek-flash", name: "DeepSeek Flash" },
    { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
  ],
  xai: [
    { id: "grok-4.7", name: "Grok 4.7" },
    { id: "grok-4.3", name: "Grok 4.3" },
  ],
};
const names: Record<Provider, string> = {
  codex: "ChatGPT · Codex",
  claude: "Claude Code",
  opencode: "OpenCode",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google Gemini",
  openrouter: "OpenRouter",
  groq: "Groq",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  xai: "xAI",
};
export const providers = Object.fromEntries(
  providerIds.map((id) => [
    id,
    {
      name: names[id],
      models: presets[id].map((m) => m.id),
      presets: presets[id],
    },
  ]),
) as Record<Provider, { name: string; models: string[]; presets: ModelInfo[] }>;
export const loginCommands: Record<CliId, string> = {
  codex: "codex login",
  claude: "claude auth login",
  opencode: "opencode auth login",
};
export type Selection = { provider: Provider; model: string };
export type ProviderState = {
  platform?: "mobile" | "offline" | "linked";
  active: Selection;
  models: Partial<Record<Provider, string>>;
  keys: Partial<Record<ApiId, "saved" | "environment">>;
  local: boolean;
  terminal: boolean;
  /** Lists loaded with this browser's keys and cached on the server. */
  catalogs?: Partial<Record<ApiId, ModelInfo[]>>;
};
export type CliStatus = {
  installed: boolean;
  connected: boolean;
  connections?: { value: string; label: string }[];
  models: string[];
  /** Names and groups for `models`, in the same order. */
  catalog?: ModelInfo[];
};
export const validModel = (id: string) =>
  /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,149}$/.test(id) &&
  !/^(sk-|AIza|gsk_|xai-\w{32})/.test(id);
