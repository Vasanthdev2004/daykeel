// Older system WebViews implement AbortController but lack AbortSignal.any.
// Keep the deadline and Stop button active on those releases too.
if (typeof AbortSignal.any !== "function") {
  AbortSignal.any = (signals: AbortSignal[]) => {
    const controller = new AbortController();
    for (const signal of signals) {
      if (signal.aborted) {
        controller.abort(signal.reason);
        break;
      }
      signal.addEventListener("abort", () => controller.abort(signal.reason), {
        once: true,
        signal: controller.signal,
      });
    }
    return controller.signal;
  };
}
export {};
