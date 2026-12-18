import { type ApiId, type ModelInfo, validModel } from "../lib/providers";
import { cleanName } from "../lib/model-catalog";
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

type Listed = {
  id?: unknown;
  name?: unknown;
  display_name?: unknown;
  displayName?: unknown;
  created?: unknown;
  created_at?: unknown;
  active?: unknown;
  capabilities?: { completion_chat?: unknown };
  architecture?: { output_modalities?: unknown };
};
const notChat =
  /(embed|moderation|audio|\bimage|imagine|imagen|tts|transcri|whisper|realtime|dall-e|sora|veo|lyria|rerank|guard)/i;
// Keep models that answer in text. The lists also hold speech, image,
// embedding and safety models that cannot write a layout.
function chatModel(item: Listed): item is Listed & { id: string } {
  if (typeof item?.id !== "string" || !validModel(item.id)) return false;
  if (notChat.test(item.id) || item.active === false) return false;
  if (item.capabilities?.completion_chat === false) return false;
  const output = item.architecture?.output_modalities;
  return (
    !Array.isArray(output) ||
    (output.includes("text") &&
      !output.some((kind) => kind === "audio" || kind === "video"))
  );
}
function released(item: Listed) {
  if (typeof item.created === "number") return item.created * 1000;
  const date = Date.parse(String(item.created_at ?? ""));
  return Number.isNaN(date) ? 0 : date;
}

/** Chat models for a key, newest first, with the provider's own names. */
export async function listCatalog(
  id: ApiId,
  key: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
  // The phone bridges always fetch the first page, whatever the URL says.
  pages = 5,
): Promise<ModelInfo[] | null> {
  const items: Listed[] = [];
  const seen = new Set<unknown>();
  // Anthropic pages its list. Other providers return one page.
  let url =
    endpoints[id] + "/models" + (id === "anthropic" ? "?limit=1000" : "");
  for (let page = 0; url && page < pages; page++) {
    const result = await request(url, {
      headers: auth(id, key),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (!result.ok) return null;
    const body = await result.json();
    if (!Array.isArray(body?.data)) return null;
    const fresh = body.data.filter((item: Listed) => !seen.has(item?.id));
    for (const item of fresh) seen.add(item?.id);
    items.push(...fresh);
    const last = body.last_id;
    // Stop when a page adds nothing, as a client that ignores the URL would.
    url =
      id === "anthropic" &&
      body.has_more === true &&
      fresh.length &&
      typeof last === "string" &&
      validModel(last)
        ? `${endpoints.anthropic}/models?limit=1000&after_id=${encodeURIComponent(last)}`
        : "";
  }
  const ids = new Set<string>();
  return items
    .filter(chatModel)
    .map((item) => {
      // Gemini's OpenAI-compatible list prefixes IDs with "models/". Chat and
      // the bundled list use the bare ID.
      const id = item.id.replace(/^models\//, "");
      const name = cleanName(
        item.display_name ?? item.displayName ?? item.name,
      );
      return {
        info: { id, ...(name && name !== id ? { name } : {}) } as ModelInfo,
        at: released(item),
      };
    })
    .filter(
      ({ info }) =>
        validModel(info.id) && !ids.has(info.id) && ids.add(info.id),
    )
    .sort(
      (a, b) =>
        b.at - a.at ||
        (a.info.name ?? a.info.id).localeCompare(b.info.name ?? b.info.id),
    )
    .map(({ info }) => info);
}

export async function listModels(
  id: ApiId,
  key: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
  pages?: number,
) {
  const catalog = await listCatalog(id, key, signal, request, pages);
  return catalog && catalog.map((model) => model.id);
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
