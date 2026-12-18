import { test, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { POST as settings } from "../src/app/api/providers/route";
import { POST as generate } from "../src/app/api/generate/route";
import {
  loadProfile,
  saveProfile,
  readToken,
  publicState,
} from "../src/server/provider-store";
import { cliArgs, cliEnv } from "../src/server/cli";
import * as codexAdapter from "../src/server/codex-stream";
import * as cli from "../src/server/cli";
import { generate as clientGenerate } from "../src/lib/generate";
import { ask, initial } from "../src/lib/tools";
import { layout } from "../src/lib/layout-language";

const host = "127.0.0.1:3089";
const origin = "http://" + host;
const secret = "unit-test-key-only";
const example = {
  question: "Can I afford this?",
  dates: { invoice: 5, purchase: 8, locked: false },
};
let folder: string;
let cookie: string;
function request(body: object, extra: Record<string, string> = {}) {
  return new Request(origin + "/api/providers", {
    method: "POST",
    headers: {
      host,
      origin,
      cookie,
      "X-What-If": "1",
      "Content-type": "application/json",
      ...extra,
    },
    body: JSON.stringify(body),
  });
}
async function change(data: object) {
  const res = await settings(request(data));
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Strict/);
  cookie = res.headers.get("set-cookie")!.split(";")[0];
  expect(cookie).not.toContain(secret);
  const raw = await res.text();
  expect(raw).not.toContain(secret);
  return JSON.parse(raw);
}
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "what-if-test-"));
  cookie = "";
  vi.stubEnv("WHAT_IF_DATA_DIR", folder);
  vi.stubEnv("OPENAI_API_KEY", "");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(folder, { recursive: true, force: true });
});

const codex = { provider: "codex", model: "gpt-6.3-astra" } as const;

test("new profiles use the signed-in Codex session and never fall back when signed out", async () => {
  const signedIn = vi
    .spyOn(cli, "codexSignedIn")
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const run = vi
    .spyOn(codexAdapter, "streamCodexLayout")
    .mockImplementation(async (...args) => {
      args[4](layout("purchase"));
    });
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  expect((await loadProfile()).active).toEqual(codex);
  expect(
    (
      await generate(
        request(
          { ...example, selection: codex },
          { origin: "https://example.com" },
        ),
      )
    ).status,
  ).toBe(403);
  expect(signedIn).not.toHaveBeenCalled();
  expect(
    (await generate(request({ ...example, selection: codex }))).status,
  ).toBe(401);
  expect(run).not.toHaveBeenCalled();
  const response = await generate(request({ ...example, selection: codex }));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("data: [DONE]");
  expect(run.mock.calls[0][0]).toEqual(codex.model);
  expect(api).not.toHaveBeenCalled();
});

test("a retired offline selection upgrades without losing keys or explicit model preferences", async () => {
  const legacy = {
    keys: { openai: secret },
    models: { openai: "custom-model" },
    active: { provider: "offline", model: "" },
  };
  // Recreate a profile written by an earlier release.
  const token = await saveProfile(legacy as Parameters<typeof saveProfile>[0]);
  expect(await loadProfile(token)).toEqual({ ...legacy, active: codex });
  expect(
    (await settings(request({ action: "select", ...legacy.active }))).status,
  ).toBe(400);
});

test("browser-scoped profile encrypts keys and returns to Codex after key removal", async () => {
  vi.stubEnv("OPENAI_API_KEY", "env-test-only");
  expect((await loadProfile()).active).toEqual(codex);
  const profile = await change({
    action: "select",
    provider: "openai",
    key: secret,
    model: "custom-model",
  });
  expect(profile.keys.openai).toBe("saved");
  const dir = join(folder, "providers");
  const file = await readFile(join(dir, (await readdir(dir))[0]));
  expect(file.includes(secret)).toBe(false);
  const loaded = await loadProfile(readToken(request({})));
  expect(loaded.keys.openai).toBe(secret);
  expect(JSON.stringify(publicState(loaded, true))).not.toContain(secret);
  expect((await loadProfile("b".repeat(64))).keys).toEqual({});
  expect((await loadProfile(readToken(request({})))).active).toEqual({
    provider: "openai",
    model: "custom-model",
  });
  const removed = await change({ action: "remove", provider: "openai" });
  expect(removed.keys.openai).toBe("environment");
  expect((await loadProfile(readToken(request({})))).keys).toEqual({});
  expect(removed.active).toEqual(codex);
});

test("nonlocal, cross-origin, unexpected binary, URL, key and argument inputs fail before any command", async () => {
  const launch = vi.spyOn(cli, "launchLogin").mockResolvedValue();
  const action = { action: "login", provider: "claude" };
  const cases: Record<string, string>[] = [
    { origin: "https://example.org" },
    { host: "example.org", origin: "http://example.org" },
    { "x-forwarded-host": "example.org" },
    { "x-what-if": "" },
    { "sec-fetch-site": "cross-site" },
  ];
  for (const h of cases) {
    expect((await settings(request(action, h))).status).toBe(403);
  }
  for (const data of [
    { ...action, command: "calc" },
    { ...action, provider: "other" },
    {
      action: "select",
      provider: "openai",
      baseURL: "http://example.org",
      model: "x",
      key: secret,
    },
    { action: "select", provider: "claude", key: secret, model: "x" },
    { action: "select", provider: "openai", key: secret, model: "--help" },
  ]) {
    expect((await settings(request(data))).status).toBe(400);
  }
  expect(launch).not.toHaveBeenCalled();
});

test("key lookup sends only the chosen credential to a fixed endpoint and rejects a stale selection", async () => {
  const fetcher = vi.fn<(url: string, opts: RequestInit) => Promise<Response>>(
    async () => {
      const block = {
        type: "content_block_delta",
        delta: { type: "text_delta", text: layout("purchase") },
      };
      return new Response(
        "data: " +
          JSON.stringify(block) +
          '\n\ndata: {"type":"message_stop"}\n\n',
      );
    },
  );
  vi.stubGlobal("fetch", fetcher);
  const chosen = { provider: "anthropic", model: "claude-sonnet-4-6" };
  await change({ action: "select", key: secret, ...chosen });
  expect(
    (
      await generate(
        request({
          ...example,
          selection: { provider: "openai", model: "old" },
        }),
      )
    ).status,
  ).toBe(409);
  expect(
    (await generate(request(example, { origin: "https://example.org" })))
      .status,
  ).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
  const response = await generate(request({ ...example, selection: chosen }));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("data: [DONE]");
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe("https://api.anthropic.com/v1/messages");
  expect(init.headers).toHaveProperty("x-api-key", secret);
  expect(init.body).not.toContain(secret);
  expect(JSON.parse(String(init.body))).toMatchObject({
    model: chosen.model,
    stream: true,
  });
  await change({
    action: "select",
    provider: "google",
    key: "gemini-test",
    model: "gemini-test-model",
  });
  await generate(request(example));
  expect(fetcher.mock.calls[1][0]).toBe(
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
  expect(fetcher.mock.calls[1][1].headers).toHaveProperty(
    "Authorization",
    "Bearer gemini-test",
  );
});

test("loading provider models never saves the pending key or echoes an upstream error", async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          { id: "model-1" },
          { id: "embedding-model" },
          { id: "--invalid" },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(secret, { status: 401 }));
  vi.stubGlobal("fetch", mock);
  const action = { action: "models", provider: "openrouter", key: secret };
  const res = await settings(request(action));
  expect(await res.json()).toEqual({ models: ["model-1"] });
  expect(res.headers.has("set-cookie")).toBe(false);
  expect(await (await settings(request(action))).text()).not.toContain(secret);
});

test("CLI login is explicit and only a validated program completes the stream", async () => {
  vi.stubEnv("OPENAI_API_KEY", secret);
  const status = vi.spyOn(cli, "cliStatus").mockResolvedValue({
    installed: true,
    connected: true,
    models: ["sonnet"],
  });
  const launch = vi.spyOn(cli, "launchLogin").mockResolvedValue();
  let program = layout("purchase");
  const run = vi
    .spyOn(cli, "streamCliLayout")
    .mockImplementation(async (...args) => {
      args[5](program);
    });
  expect(
    (await settings(request({ action: "login", provider: "claude" }))).status,
  ).toBe(200);
  expect(launch).toHaveBeenCalledWith("claude");
  await change({ action: "select", provider: "claude", model: "sonnet" });
  expect(status).toHaveBeenCalledWith("claude");
  const response = await generate(request(example));
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("data: [DONE]");
  expect(run.mock.calls[0].slice(0, 2)).toEqual(["claude", "sonnet"]);
  expect(JSON.parse(run.mock.calls[0][3])).toEqual(example);
  program = "malformed";
  const invalid = await (await generate(request(example))).text();
  expect(invalid).toContain('"status":422');
  expect(invalid).not.toContain("[DONE]");
  expect(cliEnv()).not.toHaveProperty("OPENAI_API_KEY");
  expect(cliArgs("claude", "opus")).toContain("--strict-mcp-config");
  expect(() => cliArgs("opencode", "--bad")).toThrow();
});

test("server streams a generation then an incremental edit, sending no ledger amounts", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  const first = initial().Studio.tools[0];
  const selection = { provider: "openai", model: "gpt-4.1-mini" } as const;
  await change({ action: "select", ...selection });
  const requests: string[] = [];
  let reply = layout("purchase");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/generate")
      return generate(request(JSON.parse(String(init.body))));
    requests.push(String(init.body));
    const sse =
      [reply.slice(0, 19), reply.slice(19)]
        .map(
          (content) =>
            "data: " +
            JSON.stringify({ choices: [{ delta: { content } }] }) +
            "\n\n",
        )
        .join("") + "data: [DONE]\n\n";
    return new Response(sse);
  });
  const signal = new AbortController().signal;
  const one = ask(
    first,
    "Can I afford it?",
    await clientGenerate(first, "Can I afford it?", signal, selection),
  )!;
  expect(one.generated).toBe(true);
  reply =
    'root = Decision([verdict, options, chart])\noptions = OptionsCompare("rent")';
  const two = ask(
    one,
    "Compare",
    await clientGenerate(one, "Compare", signal, selection),
  )!;
  expect(two.code).toEqual(layout("options"));
  expect(requests[1]).toContain("Incremental edit");
  expect(requests.join()).not.toMatch(/180000|250000|300000|80000/);
});
