import type { NativeProvider } from "./device";

export async function bridgeResponse<T extends { id: string; action: string }>(
  plugin: Pick<NativeProvider, "addListener" | "cancel"> & {
    request(options: T): Promise<{ status: number; text?: string }>;
  },
  options: T,
  signal?: AbortSignal | null,
) {
  const { id } = options;
  const stream = options.action === "generate";
  signal?.throwIfAborted();
  let closed = false;
  const stop = () => {
    if (!closed) void plugin.cancel({ id }).catch(() => {});
    closed = true;
  };
  if (!stream) {
    signal?.addEventListener("abort", stop, { once: true });
    try {
      const { status, text } = await plugin.request(options);
      signal?.throwIfAborted();
      return new Response(status === 200 ? text : null, { status });
    } finally {
      signal?.removeEventListener("abort", stop);
    }
  }

  let sink!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      sink = controller;
    },
    cancel() {
      stop();
    },
  });
  let opened = false;
  let resolve!: (response: Response) => void;
  let reject!: (reason: unknown) => void;
  const response = new Promise<Response>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  function fail() {
    if (closed) return;
    const error = new Error("Provider stream interrupted");
    if (opened) sink.error(error);
    else reject(error);
    stop();
  }
  const handle = await plugin.addListener("chunk", (chunk) => {
    if (chunk.id !== id || closed) return;
    try {
      if (!opened) {
        opened = true;
        resolve(new Response(body, { status: 200 }));
      }
      sink.enqueue(Uint8Array.from(atob(chunk.bytes), (c) => c.charCodeAt(0)));
    } catch {
      fail();
    }
  });
  if (signal?.aborted) {
    await handle.remove();
    signal.throwIfAborted();
  }
  signal?.addEventListener("abort", fail, { once: true });
  void plugin
    .request(options)
    .then(({ status }) => {
      if (closed) return;
      if (!opened)
        resolve(new Response(null, { status: status === 200 ? 502 : status }));
      sink.close();
      closed = true;
    })
    .catch(fail)
    .finally(() => {
      signal?.removeEventListener("abort", fail);
      void handle.remove().catch(() => {});
    });
  return response;
}
