import { expect, test, vi } from "vitest";
import {
  claudeCatalog,
  codexCatalog,
  openCodeCatalog,
} from "../src/server/cli";
import { listCatalog, listModels } from "../src/server/api-models";
import {
  activeModelLabel,
  cleanName,
  familyOf,
  modelLabel,
  presetModel,
  readableId,
  sameAsId,
  sanitizeCatalog,
  variantBase,
  vendorOf,
} from "../src/lib/model-catalog";
import { providers, validModel } from "../src/lib/providers";

const signal = new AbortController().signal;

test("Codex rows keep the CLI's names and priority order and skip hidden models", () => {
  const output = JSON.stringify({
    models: [
      { slug: "gpt-b", display_name: "GPT B", visibility: "list", priority: 6 },
      {
        slug: "gpt-old",
        display_name: "GPT Old",
        description: "Legacy model for coding.",
        visibility: "list",
        priority: 7,
      },
      {
        slug: "gpt-older",
        visibility: "list",
        priority: 8,
        upgrade: { model: "gpt-b" },
      },
      {
        slug: "gpt-a",
        display_name: "GPT A",
        description: "Fast\nmodel.",
        visibility: "list",
        priority: 1,
      },
      { slug: "gpt-hidden", visibility: "hide", priority: 0 },
      { slug: "--help", visibility: "list", priority: 2 },
      { slug: "gpt-c", visibility: "list" },
    ],
  });
  expect(codexCatalog(output)).toEqual([
    {
      id: "gpt-a",
      name: "GPT A",
      description: "Fast model.",
      vendor: "openai",
    },
    { id: "gpt-b", name: "GPT B", vendor: "openai" },
    // Codex labels older models "Legacy" or offers an upgrade from them.
    {
      id: "gpt-old",
      name: "GPT Old",
      description: "Legacy model for coding.",
      vendor: "openai",
      legacy: true,
    },
    { id: "gpt-older", vendor: "openai", legacy: true },
    { id: "gpt-c", vendor: "openai" },
  ]);
});

test("Claude Code rows use release IDs, keep aliases and ignore account details", () => {
  const reply = {
    type: "control_response",
    response: {
      subtype: "success",
      request_id: "daykeel-models",
      response: {
        account: { email: "private@example.com" },
        models: [
          {
            value: "default",
            resolvedModel: "claude-opus-5-5",
            displayName: "Default (recommended)",
          },
          {
            value: "opus",
            resolvedModel: "claude-opus-5-5",
            displayName: "Opus 5.5",
            description: "For complex work and everyday tasks",
          },
          {
            value: "fable",
            resolvedModel: "claude-fable-5-2",
            displayName: "Fable 5.2",
          },
          {
            value: "sonnet",
            resolvedModel: "claude-sonnet-5-5[1m]",
            displayName: "Sonnet 5.5",
          },
          {
            value: "claude-opus-4-8",
            resolvedModel: "claude-opus-4-8",
            displayName: "Opus 4.8",
            description: "",
            overflow: true,
          },
          { value: "--model", displayName: "Bad" },
        ],
      },
    },
  };
  const models = claudeCatalog(
    "warning: not json\n" + JSON.stringify(reply) + "\n",
  );
  expect(models).toEqual([
    {
      id: "claude-opus-5-5",
      name: "Opus 5.5",
      description: "For complex work and everyday tasks",
      vendor: "anthropic",
      aliases: ["opus"],
    },
    {
      id: "claude-fable-5-2",
      name: "Fable 5.2",
      vendor: "anthropic",
      aliases: ["fable"],
    },
    // An unusual resolved ID falls back to the alias the CLI accepts.
    { id: "sonnet", name: "Sonnet 5.5", vendor: "anthropic" },
    {
      id: "claude-opus-4-8",
      name: "Opus 4.8",
      vendor: "anthropic",
      legacy: true,
    },
  ]);
  expect(JSON.stringify(models)).not.toContain("example.com");
  expect(claudeCatalog("")).toEqual([]);
  expect(claudeCatalog('{"type":"result"}')).toEqual([]);
});

test("OpenCode rows group by connection, use cached names and lead with dated releases", () => {
  const lines = [
    "openrouter/scaledown/toolcall-fast:free",
    "openrouter/anthropic/claude-opus-5.5",
    "openrouter/openai/gpt-6.3-astra",
    "openrouter/meta-llama/llama-4-old",
    "ollama-cloud/kimi-k3",
    "openrouter/qwen/qwen4:tee",
    "openrouter/qwen/qwen4",
    "openrouter/openai/gpt-6.2-astra",
  ];
  const names = {
    openrouter: {
      name: "OpenRouter",
      models: {
        "openai/gpt-6.2-astra": {
          name: "OpenAI: GPT-6.2 Astra",
          family: "gpt-astra",
          release_date: "2026-08-01",
        },
        "anthropic/claude-opus-5.5": {
          name: "Anthropic: Claude Opus 5.5",
          release_date: "2026-11-24",
        },
        "meta-llama/llama-4-old": {
          name: "Llama 4 Old",
          release_date: "2025-04-05",
          status: "deprecated",
        },
        "qwen/qwen4": { name: "Qwen4", release_date: "2026-09-01" },
      },
    },
    "ollama-cloud": {
      models: { "kimi-k3": { name: "kimi-k3", family: "kimi" } },
    },
  };
  const connections = new Map([
    ["openrouter", "OpenRouter"],
    ["ollama-cloud", "Ollama Cloud"],
  ]);
  const catalog = openCodeCatalog(lines, connections, names);
  expect(catalog.map((m) => [m.id, m.name, m.vendor, m.group])).toEqual([
    [
      "openrouter/anthropic/claude-opus-5.5",
      "Claude Opus 5.5",
      "anthropic",
      "OpenRouter",
    ],
    ["openrouter/qwen/qwen4", "Qwen4", "qwen", "OpenRouter"],
    // A variant follows the model it derives from.
    ["openrouter/qwen/qwen4:tee", undefined, "qwen", "OpenRouter"],
    // Newer than the cache, it leads the family the cache knows.
    ["openrouter/openai/gpt-6.3-astra", undefined, "openai", "OpenRouter"],
    [
      "openrouter/openai/gpt-6.2-astra",
      "GPT-6.2 Astra",
      "openai",
      "OpenRouter",
    ],
    // Unknown to the cache and to every known family, it follows them.
    [
      "openrouter/scaledown/toolcall-fast:free",
      undefined,
      undefined,
      "OpenRouter",
    ],
    ["openrouter/meta-llama/llama-4-old", "Llama 4 Old", "meta", "OpenRouter"],
    ["ollama-cloud/kimi-k3", undefined, "moonshot", "Ollama Cloud"],
  ]);
  expect(catalog.find((m) => m.legacy)?.id).toBe(
    "openrouter/meta-llama/llama-4-old",
  );
  // Without the cache every reported model is still listed.
  expect(openCodeCatalog(lines, connections).map((m) => m.id)).toEqual(
    expect.arrayContaining(lines),
  );
});

test("labels, makers and cleanup never change the model ID", () => {
  expect(vendorOf("anthropic/claude-sonnet-5.5")).toBe("anthropic");
  expect(vendorOf("gpt-oss:120b")).toBe("openai");
  expect(vendorOf("glm-5.4")).toBe("zai");
  expect(vendorOf("deepseek-r1-distill-llama-70b")).toBe("deepseek");
  expect(vendorOf("beam")).toBeUndefined();
  expect(vendorOf("ollama-cloud")).toBeUndefined();
  expect(cleanName("Anthropic: Claude Opus 5.5")).toBe("Claude Opus 5.5");
  expect(cleanName("a\u202ebc\n" + "x".repeat(200))?.length).toBe(80);
  expect(sameAsId("GPT-6.1 Terra", "gpt-6.1-terra")).toBe(true);
  expect(sameAsId("Opus 5.5", "claude-opus-5-5")).toBe(false);
  expect(presetModel("claude", "opus")).toMatchObject({
    id: "opus",
    name: "Opus 5.5",
  });
  expect(modelLabel("claude", "sonnet")).toBe("Sonnet 5.5");
  expect(modelLabel("openai", "custom/saved-model")).toBe("custom/saved-model");
  // Unnamed shared rows read as names. Variant tags stay visible.
  expect(modelLabel("opencode", "openrouter/z-ai/glm-5")).toBe("GLM 5");
  expect(readableId("openrouter/z-ai/glm-5.3:free")).toBe("GLM 5.3 (free)");
  expect(readableId("deepseek-v4.1-flash-1214:tee")).toBe(
    "DeepSeek V4.1 Flash 1214 (TEE)",
  );
  expect(readableId("ollama-cloud/nemotron-3-nano:30b")).toBe(
    "Nemotron 3 Nano 30B",
  );
  expect(readableId("qwen4-35b-a3b")).toBe("Qwen4 35B A3B");
  const ids = new Set(["a/x", "a/x-1214", "a/x-1214:tee", "a/y:free"]);
  expect(variantBase("a/x-1214:tee", ids)).toBe("a/x-1214");
  expect(variantBase("a/x-1214", ids)).toBe("a/x");
  // Without a listed base, a tag is part of the model's own name.
  expect(variantBase("a/y:free", ids)).toBeUndefined();
  expect(variantBase("a/x", ids)).toBeUndefined();
  expect(familyOf("openrouter/openai/gpt-6.3-astra:free")).toBe("gpt-astra");
  expect(familyOf("hy4")).toBe("");
  // A bare ID borrows a bundled name when one is known.
  expect(modelLabel("opencode", "openrouter/openai/gpt-6.3-astra")).toBe(
    "GPT-6.3-Astra",
  );
  expect(modelLabel("openai", "gpt-6.1-terra")).toBe("GPT-6.1 Terra");
  expect(
    modelLabel("anthropic", "claude-x", [{ id: "claude-x", name: "Claude X" }]),
  ).toBe("Claude X");
  expect(
    activeModelLabel({
      active: { provider: "openrouter", model: "a/b" },
      models: {},
      keys: { openrouter: "saved" },
      local: true,
      terminal: false,
      catalogs: { openrouter: [{ id: "a/b", name: "Model B" }] },
    }),
  ).toBe("Model B");
  // CLI rows use the list the CLI last reported.
  expect(
    activeModelLabel(
      {
        active: { provider: "opencode", model: "ollama-cloud/glm-5.4" },
        models: {},
        keys: {},
        local: true,
        terminal: false,
      },
      { opencode: [{ id: "ollama-cloud/glm-5.4", name: "GLM-5.4" }] },
    ),
  ).toBe("GLM-5.4");
  expect(
    sanitizeCatalog([
      { id: "ok", name: "  Fine  ", vendor: "openai", group: "G" },
      { id: "ok" },
      { id: "sk-secret-looking" },
      { id: "--flag" },
      { id: 5 },
      null,
      { id: "two", vendor: "unknown", aliases: ["opus", "--x"], legacy: 1 },
    ]),
  ).toEqual([
    { id: "ok", name: "Fine", vendor: "openai", group: "G" },
    { id: "two", aliases: ["opus"] },
  ]);
  for (const id of Object.values(providers).flatMap((p) => p.models))
    expect(validModel(id)).toBe(true);
  expect(providers.codex.models[0]).toBe("gpt-6.3-astra");
});

test("API catalogs keep chat models with their own names, newest first", async () => {
  const request = vi.fn(async () =>
    Response.json({
      data: [
        { id: "old/model", name: "Old: Model", created: 100 },
        { id: "new/model", name: "Maker: New Model", created: 300 },
        {
          id: "draw/model",
          created: 200,
          architecture: { output_modalities: ["image"] },
        },
        {
          id: "speak/model",
          created: 200,
          architecture: { output_modalities: ["text", "audio"] },
        },
        { id: "maker/text-embedding-4", created: 400 },
        { id: "maker/llama-guard-5", created: 400 },
        { id: "mistral-ocr", capabilities: { completion_chat: false } },
        { id: "retired", active: false },
      ],
    }),
  );
  expect(
    await listCatalog(
      "openrouter",
      "test-only",
      signal,
      request as typeof fetch,
    ),
  ).toEqual([
    { id: "new/model", name: "New Model" },
    { id: "old/model", name: "Model" },
  ]);
  expect(
    await listModels(
      "openrouter",
      "test-only",
      signal,
      request as typeof fetch,
    ),
  ).toEqual(["new/model", "old/model"]);
});

test("Anthropic catalogs follow pages and stop when a page adds nothing", async () => {
  const page = (ids: string[], more: boolean) =>
    Response.json({
      data: ids.map((id, i) => ({
        id,
        display_name: id.toUpperCase(),
        created_at: `2026-1${ids.length - i}-01T00:00:00Z`,
      })),
      has_more: more,
      last_id: ids.at(-1),
    });
  const request = vi
    .fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(page(["claude-b", "claude-a"], true))
    .mockResolvedValueOnce(page(["claude-c"], true))
    .mockResolvedValueOnce(page(["claude-c"], true));
  const catalog = await listCatalog(
    "anthropic",
    "test-only",
    signal,
    request as unknown as typeof fetch,
  );
  expect(catalog?.map((m) => m.id)).toEqual([
    "claude-b",
    "claude-a",
    "claude-c",
  ]);
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "https://api.anthropic.com/v1/models?limit=1000",
    "https://api.anthropic.com/v1/models?limit=1000&after_id=claude-a",
    "https://api.anthropic.com/v1/models?limit=1000&after_id=claude-c",
  ]);
  expect(request.mock.calls[0][1].headers).toHaveProperty(
    "x-api-key",
    "test-only",
  );
  expect(request.mock.calls[0][1].redirect).toBe("error");
});

test("Gemini IDs drop the models/ prefix and repeat only once", async () => {
  const request = vi.fn(async () =>
    Response.json({
      data: [
        { id: "models/gemini-4-hydrogen", display_name: "Gemini 4 Hydrogen" },
        { id: "gemini-4-hydrogen" },
        { id: "models/gemini-4-carbon" },
        { id: "models/text-embedding-9" },
      ],
    }),
  );
  expect(
    await listCatalog("google", "test-only", signal, request as typeof fetch),
  ).toEqual([
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
    { id: "gemini-4-carbon" },
  ]);
});

test("a bridge that ignores the URL is asked for one page only", async () => {
  const request = vi.fn(async () =>
    Response.json({
      data: Array.from({ length: 20 }, (_, i) => ({ id: `claude-${i}` })),
      has_more: true,
      last_id: "claude-19",
    }),
  );
  const ids = await listModels(
    "anthropic",
    "",
    signal,
    request as typeof fetch,
    1,
  );
  expect(ids).toHaveLength(20);
  expect(request).toHaveBeenCalledTimes(1);
});
