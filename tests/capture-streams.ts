import type { Page } from "@playwright/test";

export function captureStreams(page: Page) {
  // Chromium doesn't always retain SSE bodies for Playwright. Read a copy
  // of the actual fetch stream and leave the original for the app to consume.
  return page.evaluateHandle(() => {
    const captured: Promise<{
      stream: string;
      chunks: number;
      previews: number[];
      firstMs: number;
      doneMs: number;
    }>[] = [];
    const fetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const start = performance.now();
      const response = await fetch(...args);
      if (new URL(response.url).pathname === "/api/generate")
        captured.push(
          (async () => {
            const reader = response
              .clone()
              .body!.pipeThrough(new TextDecoderStream())
              .getReader();
            const previews: number[] = [];
            const article = document.querySelector("article.finance")!;
            const observer = new MutationObserver(() => {
              const count = Number(article.getAttribute("data-ready-blocks"));
              if (
                count &&
                previews.at(-1) !== count &&
                article.querySelector(".verdict")
              ) {
                previews.push(count);
              }
            });
            observer.observe(article, {
              subtree: true,
              attributes: true,
              childList: true,
            });
            let stream = "",
              chunks = 0,
              firstMs = 0;
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                stream += value;
                if (!firstMs && stream.includes('"content"'))
                  firstMs = Math.round(performance.now() - start);
                chunks++;
                if (stream.includes("[DONE]")) break;
              }
              return {
                stream,
                chunks,
                previews,
                firstMs,
                doneMs: Math.round(performance.now() - start),
              };
            } finally {
              observer.disconnect();
              reader.releaseLock();
            }
          })(),
        );
      return response;
    };
    return captured;
  });
}
