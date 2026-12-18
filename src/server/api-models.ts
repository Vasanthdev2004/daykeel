import { type ApiId, validModel } from "../lib/providers";
import { claudeText } from "./provider-events";
import { sseLineIterator } from "../lib/sseLines";
import { streamLayout } from "./layout-stream";
const endpoints: Record<ApiId, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
  deepseek: "https://api.deepseek.com",
  xai: "https://api.x.ai/v1",
};
function auth(id: ApiId, key: string): Record<string, string> {
  return id === "anthropic"
    ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
    : { Authorization: "Bearer " + key };
}

export async function listModels(
  id: ApiId,
  key: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
) {
  const result = await request(endpoints[id] + "/models", {
    headers: auth(id, key),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!result.ok) return null;
  const { data } = await result.json();
  if (!Array.isArray(data)) return null;
  return data
    .map((item) => item?.id)
    .filter(
      (id): id is string =>
        typeof id === "string" &&
        validModel(id) &&
        !/(embedding|moderation|audio|image-|tts-|transcribe|whisper|realtime|dall-e)/i.test(
          id,
        ),
    )
    .sort();
}

export async function apiLayout(
  id: ApiId,
  key: string,
  model: string,
  system: string,
  input: string,
  signal: AbortSignal,
  previous?: string,
  request: typeof fetch = fetch,
  stream: import("./layout-stream").TextStream = (signal, produce) =>
    streamLayout(signal, previous, produce),
) {
  const anthropic = id === "anthropic";
  const user = { role: "user", content: input };
  const body = anthropic
    ? { model, system, stream: true, max_tokens: 900, messages: [user] }
    : {
        model,
        stream: true,
        ...(id === "openai"
          ? { max_completion_tokens: 2000 }
          : { max_tokens: 2000 }),
        messages: [{ role: "system", content: system }, user],
      };
  const upstream = await request(
    endpoints[id] + (anthropic ? "/messages" : "/chat/completions"),
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth(id, key) },
      cache: "no-store",
      redirect: "error",
      signal,
      body: JSON.stringify(body),
    },
  );
  if (!upstream.ok || !upstream.body) {
    const status = [400, 401, 403, 404, 429].includes(upstream.status)
      ? upstream.status
      : 502;
    return new Response(null, { status });
  }
  return stream(signal, async (active, emit) => {
    for await (const line of sseLineIterator(upstream, active)) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (!anthropic && data === "[DONE]") return;
      const event = JSON.parse(data);
      if (event.error || event.type === "error")
        throw Error("Provider stream failed");
      if (anthropic && event.type === "message_stop") return;
      const choice = event.choices?.[0];
      const reason = anthropic
        ? event.delta?.stop_reason
        : choice?.finish_reason;
      if (
        reason &&
        !(anthropic ? ["end_turn", "stop_sequence"] : ["stop"]).includes(reason)
      )
        throw Error("Incomplete layout");
      // Never forward raw provider events, reasoning, tool calls or error details.
      const content = anthropic ? claudeText(event) : choice?.delta?.content;
      if (content == null || content === "") continue;
      if (typeof content !== "string") throw Error("Invalid text delta");
      emit(content);
    }
    throw Error("Incomplete provider stream");
  });
}
