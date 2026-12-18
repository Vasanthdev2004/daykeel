import { afterEach, expect, test, vi } from "vitest";
import { layout } from "../src/lib/layout-language";
import { apiLayout } from "../src/server/api-models";
import { cliArgs, streamCliLayout } from "../src/server/cli";
import { cliEventReader } from "../src/server/provider-events";

afterEach(() => vi.unstubAllGlobals());

function delta(text: string) {
  return {
    type: "content_block_delta",
    index: 0,
    delta: { type: "text_delta", text },
  };
}
function frame(event: object) {
  return "data: " + JSON.stringify(event) + "\r\n\r\n";
}
function mockAnthropic(input: BodyInit, signal = new AbortController().signal) {
  vi.stubGlobal("fetch", async () => new Response(input));
  return apiLayout(
    "anthropic",
    "test-key",
    "sonnet",
    "system",
    "prompt",
    signal,
  );
}

test("Anthropic streams each text event before completion across arbitrary UTF-8 and CRLF boundaries", async () => {
  const encoder = new TextEncoder();
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const response = await mockAnthropic(
    new ReadableStream({
      start(controller) {
        source = controller;
      },
    }),
  );
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  const send = (text: string) => source.enqueue(encoder.encode(text));
  send(
    "event: content_block_delta\r\n" +
      frame({
        type: "content_block_delta",
        delta: { type: "thinking_delta", thinking: "private" },
      }),
  );
  send(frame(delta("root = ")).slice(0, -1));
  send("\n");
  const first = await reader.read();
  expect(first.value).toBe(
    'data: {"choices":[{"delta":{"content":"root = "}}]}\n\n',
  );
  for (const byte of encoder.encode(
    frame({ glyph: "€", ...delta(layout("purchase").slice("root = ".length)) }),
  ))
    source.enqueue(new Uint8Array([byte]));
  expect((await reader.read()).value).toContain('"content":"Decision(');
  send(frame({ type: "message_stop" }));
  expect((await reader.read()).value).toBe("data: [DONE]\n\n");
  expect((await reader.read()).done).toBe(true);
});

test("Anthropic truncation or streamed errors cannot mark a partial layout complete or leak provider details", async () => {
  for (const tail of [
    "",
    frame({ type: "error", error: { message: "private upstream error" } }),
    frame({ type: "message_delta", delta: { stop_reason: "max_tokens" } }) +
      frame({ type: "message_stop" }),
    "data: {bad}\n\n",
  ]) {
    const response = await mockAnthropic(frame(delta("root")) + tail);
    const body = await response.text();
    expect(body).toContain('"status":502');
    expect(body).not.toMatch(/private|DONE/);
  }
});

test("stopping a downstream reader cancels the Anthropic stream", async () => {
  const cancel = vi.fn();
  const response = await mockAnthropic(new ReadableStream({ cancel }));
  await response.body!.cancel();
  expect(cancel).toHaveBeenCalledTimes(1);
});

test("OpenAI-compatible streams forward only text, validating a patch against the previous layout", async () => {
  const patch =
    'root = Decision([verdict, price, chart])\nprice = PriceControl("purchase")';
  const input =
    frame({ choices: [{ delta: { reasoning_content: "private" } }] }) +
    frame({ choices: [{ delta: { content: patch } }] }) +
    "data: [DONE]\n\n";
  vi.stubGlobal("fetch", async () => new Response(input));
  const call = (previous?: string) =>
    apiLayout(
      "openai",
      "test-key",
      "model",
      "system",
      "prompt",
      new AbortController().signal,
      previous,
    );
  const valid = await (await call(layout("purchase"))).text();
  expect(valid).toContain("PriceControl");
  expect(valid).toContain("data: [DONE]");
  expect(valid).not.toContain("private");
  const invalid = await (await call()).text();
  expect(invalid).toContain('"status":422');
  expect(invalid).not.toContain("data: [DONE]");
});

test("Claude Code emits only root text deltas, never reasoning or duplicate snapshots", () => {
  const args = cliArgs("claude", "sonnet");
  expect(args).toContain("--include-partial-messages");
  expect(args).toContain("--verbose");
  expect(args[args.indexOf("--output-format") + 1]).toBe("stream-json");
  const chunks: string[] = [];
  const reader = cliEventReader("claude", (text) => chunks.push(text));
  const line = (event: object) => reader.write(JSON.stringify(event) + "\n");
  line({
    type: "stream_event",
    parent_tool_use_id: "ignored",
    event: delta("private"),
  });
  line({
    type: "stream_event",
    event: {
      type: "content_block_delta",
      delta: { type: "thinking_delta", thinking: "private" },
    },
  });
  line({
    type: "stream_event",
    event: {
      type: "content_block_start",
      content_block: { type: "text", text: "root" },
    },
  });
  const second = JSON.stringify({ type: "stream_event", event: delta(" = ") });
  reader.write(second.slice(0, 22));
  expect(chunks).toEqual(["root"]);
  reader.write(second.slice(22) + "\r\n");
  expect(chunks).toEqual(["root", " = "]);
  line({
    type: "assistant",
    message: { content: [{ type: "text", text: "root = " }] },
  });
  reader.write(
    JSON.stringify({ type: "result", subtype: "success", result: "root = " }),
  );
  reader.finish();
  expect(chunks).toEqual(["root", " = "]);
});

test("OpenCode forwards complete text parts and reconciles optional deltas by part ID", () => {
  const chunks: string[] = [];
  const reader = cliEventReader("opencode", (text) => chunks.push(text));
  const line = (event: object) => reader.write(JSON.stringify(event) + "\n");
  line({ type: "reasoning", part: { text: "private" } });
  line({ type: "text", part: { id: "one", text: "root" } });
  line({ type: "text_delta", partID: "two", delta: " = " });
  expect(chunks).toEqual(["root", " = "]);
  line({ type: "text", part: { id: "two", text: " = Decision" } });
  line({ type: "text", part: { id: "two", text: " = Decision" } });
  reader.finish();
  expect(chunks).toEqual(["root", " = ", "Decision"]);
});

test("CLI streams fail closed on abort, oversized output and partial Claude Code responses", async () => {
  const aborted = new AbortController();
  aborted.abort();
  await expect(
    streamCliLayout(
      "claude",
      "sonnet",
      "system",
      "input",
      aborted.signal,
      vi.fn(),
    ),
  ).rejects.toThrow();
  const reader = cliEventReader("claude", vi.fn());
  reader.write(
    JSON.stringify({ type: "stream_event", event: delta("root") }) + "\n",
  );
  expect(() => reader.finish()).toThrow("Incomplete");
  expect(() =>
    reader.write(
      JSON.stringify({ type: "stream_event", event: delta("x".repeat(1801)) }) +
        "\n",
    ),
  ).toThrow("Invalid");
});
