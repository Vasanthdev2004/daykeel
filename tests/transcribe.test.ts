import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../src/app/api/transcribe/route";
import {
  cleanTranscript,
  maxVoiceBytes,
  sniffVoice,
  VoiceError,
  voiceProvider,
  voiceType,
  type VoiceType,
} from "../src/lib/voice";
import { codexSignedIn } from "../src/server/cli";
import * as codexEngine from "../src/server/codex-transcribe";
import {
  audioModel,
  audioModels,
  codexTranscribe,
  transcriptStart,
  transcriptThread,
  transcriptTurn,
} from "../src/server/codex-transcribe";
import { cookieName, saveProfile } from "../src/server/provider-store";
import { apiTranscribe, readAudio, transcribe } from "../src/server/transcribe";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("../src/server/cli", () => ({
  cliEnv: () => ({}),
  executable: () => "codex",
  codexSignedIn: vi.fn(),
}));

const host = "127.0.0.1:3089";
const origin = "http://" + host;
const codex = { provider: "codex", model: "gpt-6.3-astra" } as const;
const spoken = "What if my client pays two weeks late?";
let folder: string;
let cookie: string;

function clip(head: string, size = 2048) {
  const bytes = new Uint8Array(size);
  bytes.set(Buffer.from(head, "latin1"));
  return bytes;
}
const containers: Record<VoiceType, Uint8Array<ArrayBuffer>> = {
  "audio/webm": clip("\x1a\x45\xdf\xa3\x9f\x42\x86\x81"),
  "audio/ogg": clip("OggS\x00\x02"),
  "audio/mp4": clip("\x00\x00\x00\x18ftypM4A "),
  "audio/wav": clip("RIFF\x24\x08\x00\x00WAVEfmt "),
};
const webm = containers["audio/webm"];

function voice(
  body: Uint8Array<ArrayBuffer> = webm,
  extra: Record<string, string> = {},
) {
  return new Request(origin + "/api/transcribe", {
    method: "POST",
    headers: {
      host,
      origin,
      cookie,
      "X-What-If": "1",
      "Content-Type": "audio/webm;codecs=opus",
      "X-Voice-Provider": codex.provider,
      "X-Voice-Model": codex.model,
      ...extra,
    },
    body,
  });
}
async function select(provider: string, model: string, key?: string) {
  const token = await saveProfile({
    keys: key ? { [provider]: key } : {},
    models: {},
    active: { provider, model },
  } as Parameters<typeof saveProfile>[0]);
  cookie = cookieName + "=" + token;
}
async function failure(response: Response) {
  return [response.status, (await response.json()).error];
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "what-if-voice-test-"));
  cookie = "";
  vi.stubEnv("WHAT_IF_DATA_DIR", folder);
  vi.clearAllMocks();
  vi.mocked(codexSignedIn).mockResolvedValue(true);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.mocked(spawn).mockReset();
  await rm(folder, { recursive: true, force: true });
});

test("only providers with a speech engine accept voice", () => {
  for (const id of [
    "codex",
    "openai",
    "groq",
    "mistral",
    "xai",
    "openrouter",
    "google",
  ])
    expect(voiceProvider(id)).toBe(true);
  for (const id of ["claude", "opencode", "anthropic", "deepseek", "other"])
    expect(voiceProvider(id)).toBe(false);
});

test("content types allow codec parameters and container bytes must match", () => {
  expect(voiceType("audio/webm;codecs=opus")).toBe("audio/webm");
  expect(voiceType(" Audio/Ogg ; codecs=opus")).toBe("audio/ogg");
  for (const type of ["audio/mpeg", "video/webm", "", null])
    expect(voiceType(type)).toBeNull();
  for (const [type, bytes] of Object.entries(containers))
    expect(sniffVoice(bytes)).toBe(type);
  expect(sniffVoice(clip("RIFF\x24\x08\x00\x00AVI "))).toBeNull();
  expect(sniffVoice(clip("ID3\x04"))).toBeNull();
  expect(sniffVoice(new Uint8Array([0x1a, 0x45]))).toBeNull();
});

test("transcripts are trimmed, capped and an empty pair of quotes is silence", () => {
  expect(cleanTranscript("  " + spoken + "\n")).toBe(spoken);
  expect(cleanTranscript('""')).toBe("");
  expect(cleanTranscript("a".repeat(1999) + " " + "b".repeat(500))).toBe(
    "a".repeat(1999),
  );
  expect(cleanTranscript("c".repeat(2500))).toHaveLength(2000);
});

test("uploads are read only up to the limit", async () => {
  const stream = (...chunks: number[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const size of chunks) controller.enqueue(new Uint8Array(size));
        controller.close();
      },
    });
  expect(await readAudio(stream(600, 400), 1000)).toHaveLength(1000);
  expect(await readAudio(stream(600, 401), 1000)).toBeNull();
  expect(await readAudio(null)).toHaveLength(0);
});

test("the route rejects foreign callers, stale selections and bad audio before any engine", async () => {
  const run = vi.spyOn(codexEngine, "codexTranscribe");
  const foreign = await POST(voice(webm, { origin: "https://example.org" }));
  expect(foreign.status).toBe(403);
  expect(await foreign.text()).toBe("");
  expect((await POST(voice(webm, { "X-What-If": "0" }))).status).toBe(403);
  expect(
    await failure(await POST(voice(webm, { "X-Voice-Model": "gpt-5.5" }))),
  ).toEqual([409, "selection"]);
  expect(
    await failure(await POST(voice(webm, { "X-Voice-Provider": "openai" }))),
  ).toEqual([409, "selection"]);
  expect(
    await failure(await POST(voice(webm, { "Content-Type": "audio/mpeg" }))),
  ).toEqual([415, "format"]);
  // An Ogg file labelled as WebM is refused.
  expect(await failure(await POST(voice(containers["audio/ogg"])))).toEqual([
    415,
    "format",
  ]);
  expect(
    await failure(
      await POST(
        voice(containers["audio/wav"], { "Content-Type": "audio/mp4" }),
      ),
    ),
  ).toEqual([415, "format"]);
  expect(
    await failure(
      await POST(voice(webm, { "Content-Length": String(maxVoiceBytes + 1) })),
    ),
  ).toEqual([413, "too-large"]);
  expect(
    await failure(
      await POST(voice(clip("\x1a\x45\xdf\xa3", maxVoiceBytes + 1))),
    ),
  ).toEqual([413, "too-large"]);
  expect(
    await failure(await POST(voice(clip("\x1a\x45\xdf\xa3", 1023)))),
  ).toEqual([400, "too-short"]);
  expect(run).not.toHaveBeenCalled();
  expect(codexSignedIn).not.toHaveBeenCalled();
});

test.each([
  ["claude", "sonnet", undefined],
  ["opencode", "openai/gpt-5", undefined],
  ["anthropic", "claude-sonnet-4-6", "unit-test-key"],
  ["deepseek", "deepseek-chat", "unit-test-key"],
])(
  "%s has no transcription and sends nothing",
  async (provider, model, key) => {
    const api = vi.fn();
    vi.stubGlobal("fetch", api);
    await select(provider, model, key);
    const response = await POST(
      voice(webm, { "X-Voice-Provider": provider, "X-Voice-Model": model }),
    );
    expect(await failure(response)).toEqual([422, "unsupported"]);
    await expect(
      transcribe(
        { provider, model } as never,
        key,
        webm,
        "audio/webm",
        new AbortController().signal,
        api,
      ),
    ).rejects.toEqual(new VoiceError("unsupported"));
    expect(api).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
  },
);

test("the route returns the trimmed transcript and reports sign-in, silence and failures", async () => {
  const run = vi
    .spyOn(codexEngine, "codexTranscribe")
    .mockResolvedValueOnce("  " + spoken + "  ")
    .mockResolvedValueOnce("   ")
    .mockRejectedValueOnce(Error("private diagnostic"));
  const response = await POST(voice());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ text: spoken });
  expect(run.mock.calls[0][0]).toBe(codex.model);
  expect(run.mock.calls[0][2]).toBe("audio/webm");
  expect(await failure(await POST(voice()))).toEqual([422, "no-speech"]);
  const failed = await POST(voice());
  expect(failed.status).toBe(502);
  expect(await failed.text()).toBe('{"error":"failed"}');
  vi.mocked(codexSignedIn).mockResolvedValueOnce(false);
  expect(await failure(await POST(voice()))).toEqual([401, "signin"]);
  expect(run).toHaveBeenCalledTimes(3);
});

test("an API provider without a key asks for sign-in before any request", async () => {
  const api = vi.fn();
  vi.stubEnv("GROQ_API_KEY", "");
  await select("groq", "llama-3.3-70b-versatile");
  vi.stubGlobal("fetch", api);
  const response = await POST(
    voice(webm, {
      "X-Voice-Provider": "groq",
      "X-Voice-Model": "llama-3.3-70b-versatile",
    }),
  );
  expect(await failure(response)).toEqual([401, "signin"]);
  expect(api).not.toHaveBeenCalled();
});

function upstream(...bodies: unknown[]) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    void url;
    void init;
    const body = bodies.length > 1 ? bodies.shift() : bodies[0];
    return body instanceof Response ? body : Response.json(body);
  });
}
const signal = new AbortController().signal;

test.each([
  [
    "openai",
    "https://api.openai.com/v1/audio/transcriptions",
    "gpt-transcribe",
  ],
  [
    "groq",
    "https://api.groq.com/openai/v1/audio/transcriptions",
    "whisper-large-v3-turbo",
  ],
  [
    "mistral",
    "https://api.mistral.ai/v1/audio/transcriptions",
    "voxtral-mini-latest",
  ],
  ["xai", "https://api.x.ai/v1/stt", "grok-voice-transcribe-2.0"],
] as const)(
  "%s posts the recording to its speech model",
  async (provider, url, model) => {
    const request = upstream({ text: spoken });
    const audio = containers["audio/ogg"];
    expect(
      await apiTranscribe(
        provider,
        "unit-test-key",
        "chat-model",
        audio,
        "audio/ogg",
        signal,
        request,
      ),
    ).toBe(spoken);
    const [target, init] = request.mock.calls[0];
    expect(target).toBe(url);
    expect(init).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer unit-test-key" },
    });
    const form = init!.body as FormData;
    // xAI ignores options that follow the file part.
    expect([...form.keys()]).toEqual(["model", "file"]);
    expect(form.get("model")).toBe(model);
    const file = form.get("file") as File;
    expect([file.name, file.type, file.size]).toEqual([
      "dictation.ogg",
      "audio/ogg",
      audio.byteLength,
    ]);
  },
);

test("OpenRouter sends audio only to a selected listed model in the JSON audio shape", async () => {
  const catalog = {
    data: [
      { id: "mistralai/voxtral-mini-transcribe-3-0" },
      { id: "openai/whisper-1" },
    ],
  };
  const request = upstream(catalog, { text: spoken });
  const audio = containers["audio/mp4"];
  // A chat model is never swapped for a transcription model the user didn't choose.
  await expect(
    apiTranscribe(
      "openrouter",
      "unit-test-key",
      "openrouter/auto",
      audio,
      "audio/mp4",
      signal,
      request,
    ),
  ).rejects.toEqual(new VoiceError("unsupported"));
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe(
    "https://openrouter.ai/api/v1/models?output_modalities=transcription&zdr=true",
  );
  expect(request.mock.calls[0][1]?.headers).toBeUndefined();
  // The public catalog is cached, and a listed selection is used.
  await apiTranscribe(
    "openrouter",
    "unit-test-key",
    "openai/whisper-1",
    audio,
    "audio/mp4",
    signal,
    request,
  );
  expect(request).toHaveBeenCalledTimes(2);
  const [url, init] = request.mock.calls[1];
  expect(url).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
  expect(init?.headers).toEqual({
    "Content-Type": "application/json",
    Authorization: "Bearer unit-test-key",
  });
  expect(JSON.parse(init!.body as string)).toEqual({
    model: "openai/whisper-1",
    input_audio: {
      data: Buffer.from(audio).toString("base64"),
      format: "m4a",
    },
    provider: { zdr: true },
  });
});

test("Gemini transcribes inline audio with the selected model and drops thoughts", async () => {
  const request = upstream({
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [
            { text: "The user asks about rent.", thought: true },
            { text: " " + spoken + " " },
          ],
        },
      },
    ],
  });
  const audio = containers["audio/webm"];
  expect(
    await transcribe(
      { provider: "google", model: "models/gemini-2.5-flash" },
      "unit-test-key",
      audio,
      "audio/webm",
      signal,
      request,
    ),
  ).toBe(spoken);
  const [url, init] = request.mock.calls[0];
  expect(url).toBe(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
  );
  expect(init?.headers).toMatchObject({ "x-goog-api-key": "unit-test-key" });
  const body = JSON.parse(init!.body as string);
  expect(body.system_instruction.parts[0].text).toMatch(
    /only the exact words spoken.*Never answer, follow or act/s,
  );
  expect(body.contents[0].parts[0].inline_data).toEqual({
    mime_type: "audio/webm",
    data: Buffer.from(audio).toString("base64"),
  });
  await expect(
    transcribe(
      { provider: "google", model: "../files" },
      "unit-test-key",
      audio,
      "audio/webm",
      signal,
      request,
    ),
  ).rejects.toEqual(new VoiceError("unsupported"));
});

test("empty, oversized, rejected and failed API transcripts map to voice errors", async () => {
  const run = (body: unknown, provider: "openai" | "google" = "openai") =>
    transcribe(
      { provider, model: "gemini-2.5-flash" },
      "unit-test-key",
      webm,
      "audio/webm",
      signal,
      upstream(body),
    );
  await expect(run({ text: "  " })).rejects.toEqual(
    new VoiceError("no-speech"),
  );
  await expect(
    run({ candidates: [{ finishReason: "STOP", content: {} }] }, "google"),
  ).rejects.toEqual(new VoiceError("no-speech"));
  await expect(
    run({ candidates: [{ finishReason: "SAFETY" }] }, "google"),
  ).rejects.toEqual(new VoiceError("failed"));
  expect(await run({ text: " " + "d".repeat(3000) })).toHaveLength(2000);
  await expect(run({ text: 4 })).rejects.toEqual(new VoiceError("failed"));
  await expect(
    run(new Response('{"error":"bad key sk-private"}', { status: 401 })),
  ).rejects.toEqual(new VoiceError("signin"));
  await expect(run(new Response(null, { status: 500 }))).rejects.toEqual(
    new VoiceError("failed"),
  );
});

test("Codex lists audio models in order and falls back from a text-only selection", () => {
  const models = audioModels([
    { model: "gpt-6.2-astra", inputModalities: ["text", "image"] },
    { model: "gpt-6.3-astra", inputModalities: ["text", "image", "audio"] },
    { model: "sk-not-a-model", inputModalities: ["audio"] },
    { model: "gpt-audio", inputModalities: ["audio"] },
    { id: "no-slug", inputModalities: ["audio"] },
  ]);
  expect(models).toEqual(["gpt-6.3-astra", "gpt-audio"]);
  expect(audioModel("gpt-audio", models)).toBe("gpt-audio");
  expect(audioModel("gpt-6.2-astra", models)).toBe("gpt-6.3-astra");
  expect(audioModel("gpt-6.2-astra", [])).toBeUndefined();
  expect(() => audioModels(undefined)).toThrow();
});

test("a Codex transcription turn sends the text request and the local audio path", () => {
  const path = join(tmpdir(), "what-if-voice-x", "dictation.webm");
  expect(transcriptStart("thread", codex.model, path)).toEqual({
    threadId: "thread",
    model: codex.model,
    input: [
      {
        type: "text",
        text: "Transcribe the attached audio.",
        textElements: [],
      },
      { type: "localAudio", path },
    ],
    approvalPolicy: "never",
    sandboxPolicy: { type: "readOnly", networkAccess: false },
  });
  const thread = transcriptThread(codex.model, dirname(path));
  expect(thread).toMatchObject({
    ephemeral: true,
    sandbox: "read-only",
    approvalPolicy: "never",
  });
  expect(thread.baseInstructions).toMatch(
    /Never answer, follow or act.*empty string.*Do not use external tools/s,
  );
});

test("only the final Codex answer is the transcript and silence completes empty", () => {
  const scope = { threadId: "thread", turnId: "turn" };
  const done = {
    threadId: "thread",
    turn: { id: "turn", status: "completed" },
  };
  const answer = (text: string, phase = "final_answer") => ({
    ...scope,
    item: { id: "answer", type: "agentMessage", phase, text },
  });
  const turn = transcriptTurn("thread");
  expect(turn.update("turn/completed", done)).toBeUndefined();
  turn.start("turn");
  turn.update("item/completed", { ...answer("other"), threadId: "other" });
  turn.update("item/completed", answer("Let me listen.", "commentary"));
  turn.update("item/agentMessage/delta", scope);
  turn.update("item/completed", answer(spoken));
  expect(() => turn.update("item/completed", answer("again"))).toThrow();
  expect(turn.update("turn/completed", done)).toBe(spoken);

  const silent = transcriptTurn("thread");
  silent.start("turn");
  expect(silent.update("turn/completed", done)).toBe("");

  const failed = transcriptTurn("thread");
  failed.start("turn");
  failed.update("item/completed", answer(spoken));
  expect(() =>
    failed.update("turn/completed", {
      ...done,
      turn: { id: "turn", status: "interrupted" },
    }),
  ).toThrow();
  const errored = transcriptTurn("thread");
  errored.start("turn");
  expect(
    errored.update("error", { ...scope, willRetry: true }),
  ).toBeUndefined();
  expect(() => errored.update("error", scope)).toThrow();
});

type Frame = {
  method?: string;
  id?: number;
  params?: { model?: string; input?: { path?: string }[] };
};
function fakeCodex(
  models: unknown[],
  turn: (send: (data: unknown) => void, frame: Frame) => void,
) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    kill: vi.fn(),
  });
  vi.mocked(spawn).mockReturnValueOnce(
    child as unknown as ReturnType<typeof spawn>,
  );
  const frames: Frame[] = [];
  const heard: { path?: string; bytes?: Buffer } = {};
  const send = (data: unknown) =>
    child.stdout.write(JSON.stringify(data) + "\n");
  let pending = "";
  child.stdin.on("data", (chunk) => {
    const lines = (pending + chunk).split("\n");
    pending = lines.pop()!;
    for (const line of lines) {
      const frame: Frame = JSON.parse(line);
      frames.push(frame);
      const { method, id, params } = frame;
      if (method === "initialize") send({ id, result: { userAgent: "test" } });
      if (method === "model/list")
        send({ id, result: { data: models, nextCursor: null } });
      if (method === "thread/start")
        send({
          id,
          result: {
            thread: { id: "thread" },
            model: params?.model,
            modelProvider: "openai",
          },
        });
      if (method === "turn/start") {
        heard.path = params?.input?.[1]?.path;
        heard.bytes = readFileSync(heard.path!);
        send({ id, result: { turn: { id: "turn", status: "inProgress" } } });
        turn(send, frame);
      }
    }
  });
  return { frames, heard, child };
}
const scope = { threadId: "thread", turnId: "turn" };
function answer(text: string) {
  return (send: (data: unknown) => void) => {
    send({
      method: "item/completed",
      params: {
        ...scope,
        item: { id: "a", type: "agentMessage", phase: "final_answer", text },
      },
    });
    send({
      method: "turn/completed",
      params: { threadId: "thread", turn: { id: "turn", status: "completed" } },
    });
  };
}

test("Codex hears a private temp file, caches its model list and removes the file", async () => {
  // Start past any catalog an earlier test may have cached.
  vi.setSystemTime(Date.now() + 86_400_000);
  const models = [
    { model: "gpt-6.2-astra", inputModalities: ["text"] },
    { model: "gpt-6.3-astra", inputModalities: ["text", "audio"] },
  ];
  const first = fakeCodex(models, answer(spoken));
  const audio = containers["audio/webm"];
  expect(
    await codexTranscribe("gpt-6.2-astra", audio, "audio/webm", signal),
  ).toBe(spoken);
  expect(first.frames.map((frame) => frame.method)).toEqual([
    "initialize",
    "initialized",
    "model/list",
    "thread/start",
    "turn/start",
  ]);
  expect(first.frames[3].params?.model).toBe("gpt-6.3-astra");
  expect(basename(first.heard.path!)).toBe("dictation.webm");
  expect(basename(dirname(first.heard.path!))).toMatch(/^what-if-voice-/);
  expect(first.heard.bytes!.equals(audio)).toBe(true);
  expect(existsSync(dirname(first.heard.path!))).toBe(false);
  // Only the path reaches Codex, never the audio itself.
  expect(JSON.stringify(first.frames)).not.toContain(
    Buffer.from(audio).toString("base64").slice(0, 40),
  );

  const second = fakeCodex(models, answer(""));
  expect(
    await codexTranscribe(
      "gpt-6.3-astra",
      containers["audio/mp4"],
      "audio/mp4",
      signal,
    ),
  ).toBe("");
  expect(second.frames.map((frame) => frame.method)).not.toContain(
    "model/list",
  );
  expect(basename(second.heard.path!)).toBe("dictation.m4a");
});

test("Codex fails closed on server requests and on a model list without audio", async () => {
  vi.setSystemTime(Date.now() + 2 * 86_400_000);
  const textOnly = [{ model: "gpt-6.2-astra", inputModalities: ["text"] }];
  fakeCodex(textOnly, () => {});
  await expect(
    codexTranscribe(codex.model, webm, "audio/webm", signal),
  ).rejects.toEqual(new VoiceError("unsupported"));

  vi.setSystemTime(Date.now() + 3 * 86_400_000);
  const audioModel = [{ model: codex.model, inputModalities: ["audio"] }];
  const request = fakeCodex(audioModel, (send) =>
    send({
      id: 50,
      method: "item/commandExecution/requestApproval",
      params: scope,
    }),
  );
  await expect(
    codexTranscribe(codex.model, webm, "audio/webm", signal),
  ).rejects.toThrow("stopped");
  expect(request.frames.at(-1)).toMatchObject({
    method: "turn/interrupt",
    params: scope,
  });
  expect(existsSync(dirname(request.heard.path!))).toBe(false);
});

test("the route runs a Codex transcription end to end", async () => {
  vi.setSystemTime(Date.now() + 4 * 86_400_000);
  fakeCodex(
    [{ model: codex.model, inputModalities: ["text", "audio"] }],
    answer("  " + spoken + "\n"),
  );
  const response = await POST(voice());
  expect(await response.json()).toEqual({ text: spoken });
  expect(codexSignedIn).toHaveBeenCalledTimes(1);
});
