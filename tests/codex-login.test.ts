import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { chatGptLogin } from "../src/server/codex-login";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("../src/server/cli", () => ({
  cliEnv: () => ({}),
  executable: () => "codex",
}));

const authUrl = "https://auth.openai.com/oauth/authorize?state=test";
function openLogin() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    kill: vi.fn(),
  });
  vi.mocked(spawn).mockReturnValueOnce(
    child as unknown as ReturnType<typeof spawn>,
  );
  const calls: { method: string; params?: unknown }[] = [];
  child.stdin.on("data", (chunk) => calls.push(JSON.parse(chunk.toString())));
  const send = (data: unknown) =>
    child.stdout.write(JSON.stringify(data) + "\n");
  const abort = new AbortController();
  const response = chatGptLogin(
    new Request("http://localhost/api/providers", { signal: abort.signal }),
  );
  expect(calls[0].method).toBe("initialize");
  send({ id: 1, result: { userAgent: "fixture" } });
  expect(calls[2]).toMatchObject({
    method: "account/login/start",
    params: { type: "chatgpt" },
  });
  function start(url = authUrl) {
    send({
      id: 2,
      result: {
        type: "chatgpt",
        loginId: "current",
        authUrl: url,
        secret: "never-return",
      },
    });
  }
  return { response, send, calls, start, abort };
}

test("ChatGPT forwards the authorization link and matching result only", async () => {
  const { response, send, start } = openLogin();
  start();
  const method = "account/login/completed";
  send({ method, params: { loginId: "other", success: false } });
  send({
    method,
    params: { loginId: "current", success: true, secret: "never-return" },
  });
  expect(await response.text()).toBe(
    JSON.stringify({ url: authUrl }) + '\n{"success":true}\n',
  );
});

test.each([
  "https://auth.openai.com.example.org/login",
  "blob:https://auth.openai.com/bad",
  "https://test@auth.openai.com/login",
])("blocks unexpected login URL %s", async (url) => {
  const { response, start } = openLogin();
  start(url);
  expect(await response.text()).toBe('{"success":false}\n');
});

test.each(["reader", "request"])(
  "cancels an in-progress CLI login when the %s closes",
  async (source) => {
    const { response, calls, start, abort } = openLogin();
    start();
    if (source === "reader") await response.body!.cancel();
    else {
      abort.abort();
      expect(await response.text()).toContain('{"success":false}');
    }
    expect(calls.at(-1)).toMatchObject({
      method: "account/login/cancel",
      params: { loginId: "current" },
    });
  },
);
