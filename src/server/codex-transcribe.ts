/* The app-server session mirrors codex-stream.ts. Dictation reaches Codex as a
 * localAudio input item, as T3 Code sends it from apps/server/src/
 * orchestration-v2/Adapters/CodexAdapter.ts @ c4905e1. MIT, see LICENSE.shell.
 * One ephemeral thread and one turn per recording.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { validModel } from "../lib/providers";
import {
  freshCatalog,
  transcribeInstructions,
  transcribeRequest,
  VoiceError,
  voiceExtensions,
  type VoiceType,
} from "../lib/voice";
import { cliEnv, executable } from "./cli";
import { codexStreamArgs } from "./codex-stream";

let catalog: { at: number; audio: string[] } | undefined;

// model/list names the models that hear audio. Keep Codex's order.
export function audioModels(data: unknown) {
  if (!Array.isArray(data)) throw Error("Invalid Codex model list");
  return data.flatMap((entry) =>
    typeof entry?.model === "string" &&
    validModel(entry.model) &&
    Array.isArray(entry.inputModalities) &&
    entry.inputModalities.includes("audio")
      ? [entry.model as string]
      : [],
  );
}

export function audioModel(selected: string, audio: string[]) {
  return audio.includes(selected) ? selected : audio[0];
}

export function transcriptThread(model: string, cwd: string) {
  return {
    model,
    modelProvider: "openai",
    cwd,
    ephemeral: true,
    approvalPolicy: "never",
    sandbox: "read-only",
    baseInstructions: transcribeInstructions + "\nDo not use external tools.",
  };
}

export function transcriptStart(threadId: string, model: string, path: string) {
  return {
    threadId,
    model,
    input: [
      { type: "text", text: transcribeRequest, textElements: [] },
      { type: "localAudio", path },
    ],
    approvalPolicy: "never",
    sandboxPolicy: { type: "readOnly", networkAccess: false },
  };
}

// Only the authoritative final answer counts, so deltas are ignored. Unlike a
// layout, an empty answer is valid: it is the transcript of silence.
export function transcriptTurn(threadId: string) {
  let turnId: string | undefined;
  let text: string | undefined;
  function start(id: unknown) {
    if (!id || typeof id !== "string" || (turnId && id !== turnId))
      throw Error("Unexpected Codex turn");
    turnId = id;
  }
  function update(
    method: string,
    params: {
      threadId?: string;
      turnId?: string;
      item?: { id: string; type: string; phase?: string | null; text?: string };
      turn?: { id: string; status: string };
      willRetry?: boolean;
    },
  ) {
    if (params.threadId !== threadId) return;
    const { turn, item } = params;
    if (method === "turn/started" && turn) start(turn.id);
    if (!turnId || (params.turnId ?? turn?.id) !== turnId) return;
    if (method === "error" && !params.willRetry)
      throw Error("Codex turn failed");
    if (method === "turn/completed") {
      if (turn?.status !== "completed") throw Error("Incomplete Codex turn");
      return text ?? "";
    }
    if (
      method !== "item/completed" ||
      item?.type !== "agentMessage" ||
      (item.phase && item.phase !== "final_answer")
    )
      return;
    if (text !== undefined || typeof item.text !== "string")
      throw Error("Unexpected second answer");
    text = item.text;
  }
  return {
    start,
    update,
    interrupt: () => (turnId ? { threadId, turnId } : null),
  };
}

type Reply = {
  data?: unknown;
  nextCursor?: unknown;
  thread?: { id?: string };
  model?: string;
  modelProvider?: string;
  turn?: { id?: string };
};

export async function codexTranscribe(
  model: string,
  audio: Uint8Array,
  type: VoiceType,
  signal: AbortSignal,
) {
  const binary = executable("codex");
  if (!binary || !validModel(model)) throw Error("Codex unavailable");
  signal.throwIfAborted();
  const cwd = await mkdtemp(join(tmpdir(), "what-if-voice-"));
  try {
    const path = join(cwd, "dictation" + voiceExtensions[type]);
    await writeFile(path, audio, { mode: 0o600, flag: "wx" });
    return await new Promise<string>((resolve, reject) => {
      signal.throwIfAborted();
      const child = spawn(binary, codexStreamArgs, {
        cwd,
        env: cliEnv(),
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      });
      const lines = createInterface({
        input: child.stdout,
        crlfDelay: Infinity,
      });
      const send = (message: unknown) =>
        child.stdin.write(JSON.stringify(message) + "\n");
      let active: ReturnType<typeof transcriptTurn> | undefined;
      let finished = false;
      let received = 0;
      let id = 0;
      let pending = "";
      let chosen: string | undefined;
      let pages = 0;
      const listed: string[] = [];
      // One request is outstanding at a time, so its reply carries the last id.
      function call(method: string, params: unknown) {
        pending = method;
        send({ method, id: ++id, params });
      }
      const abort = () => finish(Error("Codex transcription stopped"));
      function finish(result: string | Error) {
        if (finished) return;
        finished = true;
        signal.removeEventListener("abort", abort);
        const params = active?.interrupt();
        if (typeof result !== "string" && params && child.stdin.writable)
          send({ method: "turn/interrupt", id: ++id, params });
        lines.close();
        child.stdin.end();
        const kill = setTimeout(() => child.kill(), 750);
        kill.unref();
        child.once("close", () => clearTimeout(kill));
        if (typeof result === "string") resolve(result);
        else reject(result);
      }
      function startThread(audio: string[]) {
        chosen = audioModel(model, audio);
        if (!chosen) return finish(new VoiceError("unsupported"));
        call("thread/start", transcriptThread(chosen, cwd));
      }
      function respond(result: Reply) {
        if (pending === "initialize") {
          send({ method: "initialized" });
          if (catalog && freshCatalog(catalog.at)) startThread(catalog.audio);
          else call("model/list", {});
        } else if (pending === "model/list") {
          listed.push(...audioModels(result.data));
          const cursor = result.nextCursor;
          if (typeof cursor === "string" && cursor && ++pages < 5)
            return call("model/list", { cursor });
          catalog = { at: Date.now(), audio: listed };
          startThread(listed);
        } else if (pending === "thread/start") {
          const threadId = result.thread?.id;
          if (
            !threadId ||
            !chosen ||
            result.model !== chosen ||
            result.modelProvider !== "openai"
          )
            return abort();
          active = transcriptTurn(threadId);
          call("turn/start", transcriptStart(threadId, chosen, path));
        } else if (pending === "turn/start") active?.start(result.turn?.id);
      }
      child.once("error", abort);
      child.stdin.on("error", abort);
      child.stdout.on("error", abort);
      child.once("close", abort);
      signal.addEventListener("abort", abort, { once: true });
      lines.on("line", (line) => {
        if (finished) return;
        try {
          received += line.length;
          if (received > 4_000_000) return abort();
          const msg = JSON.parse(line);
          // This thread does not accept tool, permission or auth requests.
          if (msg.error || (msg.method && msg.id != null)) return abort();
          if (msg.id != null) {
            if (msg.id !== id || !msg.result) return abort();
            respond(msg.result);
          } else if (msg.params && active) {
            const text = active.update(msg.method, msg.params);
            if (text !== undefined) finish(text);
          }
        } catch {
          abort();
        }
      });
      call("initialize", {
        clientInfo: { name: "what_if", title: "Daykeel", version: "0.1.0" },
      });
    });
  } finally {
    await rm(cwd, {
      force: true,
      recursive: true,
      maxRetries: 6,
      retryDelay: 120,
    }).catch(() => {});
  }
}
