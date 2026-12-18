/* Text block filtering adapted from apps/server/src/orchestration-v2/
   Adapters/ClaudeAdapter.ts @ 0cf50e1. MIT, see LICENSE.shell. */

import { maxLayoutLength } from "../lib/dashboard-catalog";

// Claude Code wraps the same content block events sent by the Messages API.
// Neither tool arguments nor thinking blocks are layout program text.
export function claudeText(event: {
  type: string;
  content_block?: { type: string; text?: string };
  delta?: { type: string; text?: string };
}) {
  if (
    event.type === "content_block_start" &&
    event.content_block?.type === "text"
  )
    return event.content_block.text;
  if (
    event.type === "content_block_delta" &&
    event.delta?.type === "text_delta"
  )
    return event.delta.text;
}

export function cliEventReader(
  id: "claude" | "opencode",
  onDelta: (text: string) => void,
) {
  let partial = "";
  let output = "";
  let claudeComplete = false;
  const parts = new Map<string, string>();
  function emit(text: string | undefined) {
    if (text === undefined || text === "") return;
    if (
      typeof text !== "string" ||
      output.length + text.length > maxLayoutLength
    )
      throw Error("Invalid layout output");
    output += text;
    onDelta(text);
  }
  function line(raw: string) {
    if (!raw.trim()) return;
    const message = JSON.parse(raw);
    if (message.type === "error") throw Error("CLI failed");
    if (id === "claude") {
      if (message.parent_tool_use_id) return;
      if (message.type === "stream_event") emit(claudeText(message.event));
      // The assistant and result snapshots repeat the streamed blocks. A
      // result-only response is possible when partial messages are disabled.
      if (message.type === "result") {
        if (message.is_error || message.subtype !== "success")
          throw Error("CLI failed");
        if (!output) emit(message.result);
        claudeComplete = true;
      }
      return;
    }
    // OpenCode run --format json normally emits a whole text part. If a
    // provider sends deltas, reconcile the completed part by its id.
    if (message.type !== "text" && message.type !== "text_delta") return;
    if (message.part?.type && message.part.type !== "text") return;
    const key = message.part?.id ?? message.partID ?? "";
    const seen = parts.get(key) ?? "";
    if (message.type === "text_delta") {
      const delta = message.delta ?? message.part?.delta ?? message.text;
      if (typeof delta !== "string") throw Error("Invalid text delta");
      emit(delta);
      parts.set(key, seen + delta);
    } else {
      const text = message.part?.text ?? message.text;
      if (typeof text !== "string" || !text.startsWith(seen))
        throw Error("Invalid text part");
      emit(text.slice(seen.length));
      if (key) parts.set(key, text);
      else parts.delete(key);
    }
  }
  return {
    write(chunk: string) {
      const lines = (partial + chunk).split("\n");
      partial = lines.pop()!;
      for (const value of lines) line(value);
    },
    finish() {
      line(partial);
      if (!output || (id === "claude" && !claudeComplete))
        throw Error("Incomplete CLI output");
    },
  };
}
