import { isChatHandoff, validate } from "../lib/layout-language";
import { maxLayoutLength } from "../lib/dashboard-catalog";

type Produce = (
  signal: AbortSignal,
  emit: (text: string) => void,
) => Promise<void>;

// HTTP headers have already been sent by the time the model can fail. Only
// [DONE] authorizes a commit. An error frame discards all transient previews.
export function streamLayout(
  signal: AbortSignal,
  previous: string | undefined,
  produce: Produce,
) {
  return validatedStream(
    signal,
    produce,
    maxLayoutLength,
    (output) => isChatHandoff(output) || !!validate(output, previous),
  );
}

export type TextStream = (signal: AbortSignal, produce: Produce) => Response;
export function validatedStream(
  signal: AbortSignal,
  produce: Produce,
  limit: number,
  accept: (text: string) => boolean,
) {
  const cancel = new AbortController();
  const active = AbortSignal.any([signal, cancel.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let output = "";
      let invalid = false;
      const send = (data: string) =>
        controller.enqueue(encoder.encode("data: " + data + "\n\n"));
      try {
        active.throwIfAborted();
        await produce(active, (content) => {
          active.throwIfAborted();
          if (!content) return;
          if (output.length + content.length > limit) {
            invalid = true;
            throw Error("Oversized response");
          }
          output += content;
          send(JSON.stringify({ choices: [{ delta: { content } }] }));
        });
        active.throwIfAborted();
        invalid = !accept(output);
        if (invalid) throw Error("Invalid response");
        send("[DONE]");
      } catch {
        if (!cancel.signal.aborted)
          send(JSON.stringify({ error: { status: invalid ? 422 : 502 } }));
      } finally {
        if (!cancel.signal.aborted) controller.close();
      }
    },
    cancel() {
      cancel.abort();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
