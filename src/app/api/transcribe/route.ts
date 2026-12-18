import { isCli } from "../../../lib/providers";
import {
  maxVoiceBytes,
  minVoiceBytes,
  sniffVoice,
  VoiceError,
  type VoiceFailure,
  voiceProvider,
  voiceStatus,
  voiceTimeout,
  voiceType,
} from "../../../lib/voice";
import {
  apiKey,
  loadProfile,
  localRequest,
  readToken,
} from "../../../server/provider-store";
import { readAudio, transcribe } from "../../../server/transcribe";

const headers = { "Cache-Control": "no-store" };
function fail(error: VoiceFailure) {
  return Response.json({ error }, { status: voiceStatus[error], headers });
}

export async function POST(request: Request) {
  if (!localRequest(request)) return new Response(null, { status: 403 });
  const type = voiceType(request.headers.get("content-type"));
  if (!type) return fail("format");
  if (Number(request.headers.get("content-length")) > maxVoiceBytes)
    return fail("too-large");
  const deadline = AbortSignal.timeout(voiceTimeout);
  try {
    const profile = await loadProfile(readToken(request));
    const { provider, model } = profile.active;
    if (
      request.headers.get("x-voice-provider") !== provider ||
      request.headers.get("x-voice-model") !== model
    )
      return fail("selection");
    if (!voiceProvider(provider)) return fail("unsupported");
    const audio = await readAudio(request.body);
    if (!audio) return fail("too-large");
    if (audio.byteLength < minVoiceBytes) return fail("too-short");
    if (sniffVoice(audio) !== type) return fail("format");
    const text = await transcribe(
      profile.active,
      isCli(provider) ? undefined : apiKey(profile, provider),
      audio,
      type,
      AbortSignal.any([request.signal, deadline]),
    );
    return Response.json({ text }, { headers });
  } catch (e) {
    if (deadline.aborted) return fail("timeout");
    return fail(e instanceof VoiceError ? e.code : "failed");
  }
}
