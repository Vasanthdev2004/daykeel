/* Speech request shapes for OpenAI, xAI and OpenRouter follow T3 Code's
 * apps/server/src/speech/CloudSpeech.ts @ c4905e1. MIT, see LICENSE.shell.
 */
import { type Selection, validModel } from "../lib/providers";
import {
  cleanTranscript,
  freshCatalog,
  maxVoiceBytes,
  transcribeInstructions,
  transcribeRequest,
  VoiceError,
  voiceExtensions,
  voiceProvider,
  type VoiceProvider,
  type VoiceType,
} from "../lib/voice";
import { codexSignedIn } from "./cli";
import { codexTranscribe } from "./codex-transcribe";

type SpeechApi = Exclude<VoiceProvider, "codex">;
type Fetch = typeof fetch;
type Audio = Uint8Array<ArrayBuffer>;

// Dedicated speech models. The chat model selected for these providers
// cannot take audio, so it is not used here.
const speechModels = {
  openai: {
    url: "https://api.openai.com/v1/audio/transcriptions",
    model: "gpt-transcribe",
  },
  groq: {
    url: "https://api.groq.com/openai/v1/audio/transcriptions",
    model: "whisper-large-v3-turbo",
  },
  mistral: {
    url: "https://api.mistral.ai/v1/audio/transcriptions",
    model: "voxtral-mini-latest",
  },
  xai: { url: "https://api.x.ai/v1/stt", model: "grok-voice-transcribe-2.0" },
} as const;
const openRouterUrl = "https://openrouter.ai/api/v1/audio/transcriptions";
const openRouterCatalogUrl =
  "https://openrouter.ai/api/v1/models?output_modalities=transcription&zdr=true";
const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/";
// OpenRouter names formats by extension, and audio-only MP4 is m4a.
const openRouterFormats: Record<VoiceType, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
};
let openRouterCatalog: { at: number; ids: string[] } | undefined;

// Collects at most `limit` bytes, or null when the body is larger.
export async function readAudio(
  body: ReadableStream<Uint8Array> | null,
  limit = maxVoiceBytes,
) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (body) {
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks);
}

async function send(
  request: Fetch,
  url: string,
  init: RequestInit,
  signal: AbortSignal,
) {
  const response = await request(url, {
    ...init,
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  // A rejected key needs the same fix as a missing one. Never echo the body.
  if (response.status === 401 || response.status === 403)
    throw new VoiceError("signin");
  if (!response.ok) throw new VoiceError("failed");
  return response.json();
}

function text(body: { text?: unknown }) {
  if (typeof body?.text !== "string") throw new VoiceError("failed");
  return body.text;
}

async function speechForm(
  provider: keyof typeof speechModels,
  key: string,
  audio: Audio,
  type: VoiceType,
  signal: AbortSignal,
  request: Fetch,
) {
  const { url, model } = speechModels[provider];
  const form = new FormData();
  form.set("model", model);
  // xAI ignores options that follow the file part, so the file goes last.
  form.set(
    "file",
    new Blob([audio], { type }),
    "dictation" + voiceExtensions[type],
  );
  return text(
    await send(
      request,
      url,
      { headers: { Authorization: "Bearer " + key }, body: form },
      signal,
    ),
  );
}

async function openRouterModels(signal: AbortSignal, request: Fetch) {
  if (openRouterCatalog && freshCatalog(openRouterCatalog.at))
    return openRouterCatalog.ids;
  const response = await request(openRouterCatalogUrl, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!response.ok) throw new VoiceError("failed");
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new VoiceError("failed");
  const ids = data
    .map((entry) => entry?.id)
    .filter((id): id is string => typeof id === "string" && validModel(id));
  // The catalog is public, so the cache holds no credential.
  openRouterCatalog = { at: Date.now(), ids };
  return ids;
}

async function openRouter(
  key: string,
  selected: string,
  audio: Audio,
  type: VoiceType,
  signal: AbortSignal,
  request: Fetch,
) {
  // Audio goes only to a model the user selected, never to one picked from
  // the catalog on their behalf.
  if (!(await openRouterModels(signal, request)).includes(selected))
    throw new VoiceError("unsupported");
  return text(
    await send(
      request,
      openRouterUrl,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
        },
        body: JSON.stringify({
          model: selected,
          input_audio: {
            data: Buffer.from(audio).toString("base64"),
            format: openRouterFormats[type],
          },
          provider: { zdr: true },
        }),
      },
      signal,
    ),
  );
}

async function gemini(
  key: string,
  selected: string,
  audio: Audio,
  type: VoiceType,
  signal: AbortSignal,
  request: Fetch,
) {
  // The OpenAI-compatible model list prefixes IDs with "models/".
  const model = selected.replace(/^models\//, "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model))
    throw new VoiceError("unsupported");
  const body = await send(
    request,
    geminiUrl + model + ":generateContent",
    {
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: transcribeInstructions }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                inline_data: {
                  mime_type: type,
                  data: Buffer.from(audio).toString("base64"),
                },
              },
              { text: transcribeRequest },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
    },
    signal,
  );
  const candidate = body?.candidates?.[0];
  // Silence can finish with no parts at all.
  const parts = candidate?.content?.parts ?? [];
  if (
    !["STOP", "MAX_TOKENS"].includes(candidate?.finishReason) ||
    !Array.isArray(parts)
  )
    throw new VoiceError("failed");
  // Thinking models can return thought summaries alongside the answer.
  return parts
    .filter((part) => !part?.thought && typeof part?.text === "string")
    .map((part) => part.text as string)
    .join("");
}

export function apiTranscribe(
  provider: SpeechApi,
  key: string,
  model: string,
  audio: Audio,
  type: VoiceType,
  signal: AbortSignal,
  request: Fetch = fetch,
) {
  if (provider === "openrouter")
    return openRouter(key, model, audio, type, signal, request);
  if (provider === "google")
    return gemini(key, model, audio, type, signal, request);
  return speechForm(provider, key, audio, type, signal, request);
}

// Returns the trimmed transcript, capped for review, or throws a VoiceError
// whose code the route reports. Audio and transcripts are never logged.
export async function transcribe(
  { provider, model }: Selection,
  key: string | undefined,
  audio: Audio,
  type: VoiceType,
  signal: AbortSignal,
  request: Fetch = fetch,
) {
  if (!voiceProvider(provider)) throw new VoiceError("unsupported");
  let spoken: string;
  if (provider === "codex") {
    if (!(await codexSignedIn(signal))) throw new VoiceError("signin");
    spoken = await codexTranscribe(model, audio, type, signal);
  } else {
    if (!key) throw new VoiceError("signin");
    spoken = await apiTranscribe(
      provider,
      key,
      model,
      audio,
      type,
      signal,
      request,
    );
  }
  const text = cleanTranscript(spoken);
  if (!text) throw new VoiceError("no-speech");
  return text;
}
