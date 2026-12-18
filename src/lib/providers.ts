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
export const providers: Record<Provider, { name: string; models: string[] }> = {
  codex: { name: "ChatGPT · Codex", models: ["gpt-6.3-astra", "gpt-5.5"] },
  claude: { name: "Claude Code", models: ["sonnet", "opus", "haiku"] },
  opencode: { name: "OpenCode", models: [] },
  openai: {
    name: "OpenAI",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-5-mini", "gpt-5"],
  },
  anthropic: {
    name: "Anthropic",
    models: ["claude-sonnet-4-6", "claude-opus-4-6", "claude-haiku-4-5"],
  },
  google: {
    name: "Google Gemini",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite"],
  },
  openrouter: {
    name: "OpenRouter",
    models: [
      "openrouter/auto",
      "openai/gpt-4.1-mini",
      "anthropic/claude-sonnet-4.6",
    ],
  },
  groq: {
    name: "Groq",
    models: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"],
  },
  mistral: {
    name: "Mistral",
    models: ["mistral-small-latest", "mistral-large-latest"],
  },
  deepseek: {
    name: "DeepSeek",
    models: ["deepseek-chat", "deepseek-reasoner"],
  },
  xai: { name: "xAI", models: ["grok-4", "grok-4-fast-non-reasoning"] },
};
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
};
export type CliStatus = {
  installed: boolean;
  connected: boolean;
  connections?: { value: string; label: string }[];
  models: string[];
};
export const validModel = (id: string) =>
  /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,149}$/.test(id) &&
  !/^(sk-|AIza|gsk_|xai-\w{32})/.test(id);
