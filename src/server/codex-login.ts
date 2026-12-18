/* Adapted from apps/server/src/provider/CodexCliAuth.ts
   @ 0cf50e1. MIT, see LICENSE.shell. */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { cliEnv, executable } from "./cli";

// Each flow has its own short-lived Codex app server. The browser
// receives only the authorization URL and completion, never a CLI credential.
export function chatGptLogin(request: Request) {
  const binary = executable("codex");
  if (!binary) return new Response(null, { status: 404 });
  const child = spawn(binary, ["app-server", "--listen", "stdio://"], {
    cwd: tmpdir(),
    env: cliEnv(),
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const lines = createInterface({ input: child.stdout });
  const send = (data: unknown) =>
    child.stdin.write(JSON.stringify(data) + "\n");
  const encoder = new TextEncoder();
  let loginId: string | undefined;
  let closed = false;
  let cancel: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = (value: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      const timer = setTimeout(() => finish(false), 180_000);
      function finish(success: boolean, cancelled = false) {
        if (closed) return;
        closed = true;
        request.signal.removeEventListener("abort", stop);
        clearTimeout(timer);
        if (!success && loginId && !child.stdin.destroyed) {
          send({ method: "account/login/cancel", id: 3, params: { loginId } });
        }
        lines.close();
        child.stdin.end();
        setTimeout(() => child.kill(), 750).unref();
        if (!cancelled) {
          push({ success });
          controller.close();
        }
      }
      const stop = () => finish(false);
      cancel = () => finish(false, true);
      request.signal.addEventListener("abort", stop, { once: true });
      child.on("error", () => finish(false));
      child.stdin.on("error", () => finish(false));
      child.on("close", () => finish(false));
      lines.on("line", (line) => {
        if (closed) return;
        try {
          const msg = JSON.parse(line);
          if (msg.error) return finish(false);
          if (msg.id === 1 && msg.result) {
            send({ method: "initialized" });
            send({
              id: 2,
              method: "account/login/start",
              params: { type: "chatgpt" },
            });
          } else if (msg.id === 2 && msg.result) {
            const { type, authUrl } = msg.result;
            const url = new URL(authUrl);
            if (
              type !== "chatgpt" ||
              url.protocol !== "https:" ||
              url.origin !== "https://auth.openai.com" ||
              url.username ||
              url.password ||
              !msg.result.loginId
            )
              return finish(false);
            loginId = msg.result.loginId;
            push({ url: url.href });
          } else if (
            loginId &&
            msg.method === "account/login/completed" &&
            msg.params?.loginId === loginId
          ) {
            finish(msg.params.success === true);
          }
        } catch {
          finish(false);
        }
      });
      if (request.signal.aborted) return stop();
      send({
        id: 1,
        method: "initialize",
        params: {
          clientInfo: { name: "what_if", title: "What If", version: "0.1.0" },
        },
      });
    },
    cancel() {
      cancel();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
