import { afterEach, expect, test, vi } from "vitest";
import {
  connectDevice,
  type NativeProvider,
  type NativeRequest,
} from "../src/lib/device";
import { localRequest } from "../src/server/provider-store";
import { GET as desktopReady } from "../src/app/api/desktop/route";
import { layout } from "../src/lib/layout-language";

afterEach(() => vi.unstubAllEnvs());

test("launch identity supplements every loopback guard and fails closed", () => {
  const token = "f".repeat(64);
  const origin = "http://127.0.0.1:45823";
  function local(extra: Record<string, string> = {}) {
    return new Request(origin + "/api/desktop", {
      headers: {
        host: "127.0.0.1:45823",
        origin,
        "x-what-if": "1",
        "sec-fetch-site": "same-origin",
        ...extra,
      },
    });
  }
  vi.stubEnv("WHAT_IF_LAUNCH_TOKEN", "");
  expect(localRequest(local())).toBe(true);
  expect(desktopReady(local()).status).toBe(403);
  vi.stubEnv("WHAT_IF_LAUNCH_TOKEN", token);
  const auth = { "x-what-if-launch": token };
  expect(desktopReady(local(auth)).status).toBe(204);
  expect(desktopReady(local()).status).toBe(403);
  expect(localRequest(local())).toBe(false);
  expect(localRequest(local(auth))).toBe(true);
  const wrong: Record<string, string>[] = [
    { "x-what-if-launch": "e".repeat(64) },
    { "x-what-if-launch": "f" },
    { origin: "https://elsewhere.test" },
    { "sec-fetch-site": "cross-site" },
    { host: "elsewhere.test", origin: "http://elsewhere.test" },
    { "x-forwarded-host": "elsewhere.test" },
    { "x-what-if": "0" },
  ];
  for (const changed of wrong)
    expect(localRequest(local({ ...auth, ...changed }))).toBe(false);
  vi.stubEnv("WHAT_IF_LAUNCH_TOKEN", "malformed");
  expect(localRequest(local({ "x-what-if-launch": "malformed" }))).toBe(false);
});

function device() {
  let keySaved = false;
  let listener: (event: { id: string; bytes: string }) => void = () => {};
  let memory = "";
  let next = layout("purchase");
  let interrupted = false;
  let pending = false;
  let resolve: (value: { status: number }) => void = () => {};
  const requests: NativeRequest[] = [];
  const plugin: NativeProvider = {
    keys: async () => ({ openai: keySaved }),
    update: async ({ remove }) => {
      keySaved = !remove;
    },
    addListener: async (_, cb) => {
      listener = cb;
      return {
        remove: async () => {
          listener = () => {};
        },
      };
    },
    cancel: async () => {
      interrupted = true;
      resolve({ status: 499 });
    },
    async request(data) {
      requests.push(data);
      if (data.action === "models")
        return {
          status: 200,
          text: JSON.stringify({
            data: [{ id: "gpt-test" }, { id: "image-only" }],
          }),
        };
      if (data.action === "rates")
        return {
          status: 200,
          text: JSON.stringify([
            { base: "EUR", quote: "USD", date: "2025-04-03", rate: 1.13 },
          ]),
        };
      if (pending)
        return new Promise<{ status: number }>((yes) => {
          resolve = yes;
        });
      const bytes = Buffer.from(
        "data: " +
          JSON.stringify({ choices: [{ delta: { content: next } }] }) +
          "\n\ndata: [DONE]\n\n",
      );
      listener({ id: "another-request", bytes: "invalid" });
      for (let i = 0; i < bytes.length; i += 7)
        listener({
          id: data.id,
          bytes: bytes.subarray(i, i + 7).toString("base64"),
        });
      return { status: 200 };
    },
  };
  const storage = {
    getItem: () => memory,
    setItem: (_: string, s: string) => {
      memory = s;
    },
  };
  const boot = () => connectDevice(plugin, async () => {}, storage);
  return {
    boot,
    requests,
    store: () => memory,
    replace: (s: string) => {
      next = s;
    },
    wait: () => {
      pending = true;
    },
    stopped: () => interrupted,
  };
}
const selection = { provider: "openai", model: "gpt-test" };
const question = {
  selection,
  question: "Show the purchase",
  dates: { purchase: 8, invoice: 5, locked: false },
};
const post = (value: object) => ({ body: JSON.stringify(value) });

test("mobile key stays outside web storage and generation uses real validation on fragmented native SSE", async () => {
  const fake = device();
  const { transport } = await fake.boot();
  const settings = (args: object) =>
    transport.request("/api/providers", post(args));
  expect((await settings({ action: "login", provider: "codex" })).status).toBe(
    400,
  );
  const key = "secret-example-value";
  const changed = await (
    await settings({ ...selection, action: "select", key })
  ).json();
  expect(changed.keys).toEqual({ openai: "saved" });
  expect(JSON.stringify(changed) + fake.store()).not.toContain(key);
  expect((await fake.boot()).state.active).toEqual(selection);
  expect(
    await (await settings({ provider: "openai", action: "models" })).json(),
  ).toEqual({ models: ["gpt-test"] });
  const result = await transport.request(
    "/api/generate",
    post({ ...question, ledger: "private row", balance: 54321 }),
  );
  const text = await result.text();
  expect(text).toContain("[DONE]");
  expect(text).toContain("CashTimeline");
  const requests = JSON.stringify(fake.requests);
  expect(requests).not.toMatch(
    /private row|54321|secret-example-value|Bearer|localhost/,
  );
  fake.replace('root = MalformedCall("1000")');
  const invalid = await transport.request("/api/generate", post(question));
  const rejected = await invalid.text();
  expect(rejected).not.toContain("[DONE]");
  expect(rejected).toContain("422");
  await settings({ provider: "openai", action: "remove" });
  expect((await fake.boot()).state.keys).toEqual({});
  expect(
    (await transport.request("/api/generate", post(question))).status,
  ).toBe(401);
});

test("a standalone mobile chat uses a validated text envelope over the native stream", async () => {
  const fake = device();
  const { transport } = await fake.boot();
  await transport.request(
    "/api/providers",
    post({ ...selection, action: "select", key: "secret-mobile-test" }),
  );
  const agent = {
    agent: true,
    selection,
    question: "What is due?",
    personal: true,
    today: "2027-03-11",
    history: [],
  };
  fake.replace('{"tools":["payments"]}\nHere is the planned schedule.');
  const result = await transport.request("/api/agent", post(agent));
  expect(await result.text()).toContain("[DONE]");
  expect(fake.requests.at(-1)?.action).toBe("generate");
  expect(JSON.stringify(fake.requests)).not.toContain("secret-mobile-test");
  fake.replace('{"tools":["sendMoney"]}\nDone.');
  const denied = await transport.request("/api/agent", post(agent));
  expect(await denied.text()).toContain("422");
  expect(
    (
      await transport.request(
        "/api/agent",
        post({ ...agent, ledger: "untrusted" }),
      )
    ).status,
  ).toBe(400);
});

test("mobile rates pass only a validated pair/date query, and Stop reaches the native task", async () => {
  const fake = device(),
    { transport } = await fake.boot();
  const pair = { base: "EUR", quote: "USD", date: "2025-04-03" };
  const rates = await transport.request(
    "/api/rates",
    post({ requests: [pair] }),
  );
  expect((await rates.json()).quotes[0]).toMatchObject({
    ...pair,
    rate: "1.13",
  });
  expect(fake.requests[0].query).toBe(
    "base=EUR&quotes=USD&from=2025-03-27&to=2025-04-03",
  );
  await transport.request(
    "/api/providers",
    post({ ...selection, action: "select", key: "fake" }),
  );
  fake.wait();
  const controller = new AbortController();
  const reply = transport
    .request("/api/generate", { ...post(question), signal: controller.signal })
    .catch(() => null);
  await vi.waitFor(() => expect(fake.requests).toHaveLength(2));
  controller.abort();
  await reply;
  expect(fake.stopped()).toBe(true);
});
