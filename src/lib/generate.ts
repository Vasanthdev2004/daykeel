import { sseLineIterator } from "./sseLines";
import { post } from "./transport";
import { maxLayoutLength, previousLayout } from "./dashboard-catalog";
import type { Selection } from "./providers";
import type { Decision } from "./tools";

export class GenerationError extends Error {}

export async function generate(
  t: Decision,
  question: string,
  signal: AbortSignal,
  selection?: Selection,
  onProgress?: (partial: string) => void,
  dashboardOnly = false,
) {
  const { purchase, invoice, locked } = t.plan;
  const response = await post("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-What-If": "1" },
    body: JSON.stringify({
      selection,
      question,
      dashboardOnly: dashboardOnly || undefined,
      ...(t.plan.personal
        ? { account: "personal" }
        : { dates: { purchase, invoice, locked } }),
      previous: previousLayout(t),
    }),
    signal,
  });
  return readGeneration(
    response,
    signal,
    selection,
    onProgress,
    maxLayoutLength,
  );
}

export async function readGeneration(
  response: Response,
  signal: AbortSignal,
  selection: Selection | undefined,
  onProgress: ((partial: string) => void) | undefined,
  limit: number,
  agent = false,
) {
  function fail(status: number): never {
    const messages: Record<number, string> = {
      400: "The provider rejected the request. Check the model in Settings.",
      401:
        selection?.provider === "codex"
          ? "Sign in with ChatGPT in Settings → Providers to use Codex."
          : "Check your API key or sign-in in Settings → Providers.",
      403: "Access denied. Check your provider and model permissions.",
      404: "That model wasn’t found. Choose another in Settings → Providers.",
      409: "The active provider changed in another tab. Reload before sending.",
      422: agent
        ? "The agent returned an invalid response. No changes were made."
        : "The model returned an invalid layout. Your previous view is safe.",
      429: "The provider reached a usage limit. Try again later.",
    };
    throw new GenerationError(
      messages[status] ??
        "Generation failed. Check the selected model and sign-in in Settings → Providers.",
    );
  }
  if (!response.ok || !response.body) fail(response.status);

  // Thesys react-headless openai-completions.ts @ ddaec48. An explicit
  // terminator is mandatory here because a partial layout must never commit.
  let output = "";
  for await (const line of sseLineIterator(response, signal)) {
    signal.throwIfAborted();
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return output;
    if (!data) continue;
    const message = JSON.parse(data);
    if (message.error) fail(message.error.status ?? 502);
    const choice = message.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== "stop") fail(502);
    const content = choice?.delta?.content;
    if (content == null || content === "") continue;
    if (typeof content !== "string" || output.length + content.length > limit)
      fail(422);
    output += content;
    onProgress?.(output);
  }
  throw new GenerationError(
    "The response ended early. Your previous view is safe.",
  );
}
