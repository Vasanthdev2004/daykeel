/* Adapted from Thesys, packages/react-headless/src/stream/adapters/_shared/sseLines.ts
 * @ ddaec48. MIT, see LICENSE.visuals. */
export async function* sseLineIterator(
  response: Response,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  const stop = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      // Keep the straddling partial line (everything after the last "\n") for the
      // next chunk; it may be completed by the bytes that follow.
      buffer = lines.pop() ?? "";

      if (buffer.length > 262144) throw Error("Oversized event");
      for (const line of lines) {
        if (line.length > 262144) throw Error("Oversized event");
        if (line.trim()) yield line;
      }
    }

    // Flush the tail — a stream that ends without a trailing newline still has a
    // complete final line sitting in the buffer.
    buffer += decoder.decode();
    if (buffer.trim()) yield buffer;
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
    reader.releaseLock();
  }
}
