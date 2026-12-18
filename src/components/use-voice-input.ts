import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { isCli, providers, type Selection } from "@/lib/providers";
import {
  maxTranscript,
  maxVoiceBytes,
  minVoiceBytes,
  voiceProvider,
  voiceStatus,
  voiceType,
  type VoiceFailure,
} from "@/lib/voice";

export type VoiceIssue =
  Exclude<VoiceFailure, "too-short"> | "permission" | "microphone";
export type VoiceState =
  | { phase: "idle"; added?: boolean }
  | { phase: "starting" }
  | { phase: "recording"; since: number; first: boolean }
  | { phase: "transcribing" }
  | { phase: "error"; error: VoiceIssue };
type Session = {
  chunks: Blob[];
  controller: AbortController;
  discard?: boolean;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  context?: AudioContext;
  meter?: number;
  limit?: number;
};

const formats = [
  "audio/webm;codecs=opus",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];
const longest = 60_000;
// The server gives up at 45 s; this only covers a request that never returns.
const patience = 60_000;
const noticeKey = "what-if.voice-notice.v1";
const failures = Object.keys(voiceStatus) as VoiceFailure[];

function supported() {
  return !!navigator.mediaDevices?.getUserMedia && "MediaRecorder" in window;
}
const unchanging = () => () => {};
// The server snapshot keeps the first client render equal to the HTML.
export function useVoiceSupport() {
  return useSyncExternalStore(unchanging, supported, () => false);
}

export function voiceMessage(error: VoiceIssue, selection: Selection) {
  const { name } = providers[selection.provider];
  switch (error) {
    case "permission":
      return "Allow microphone access to use voice";
    case "microphone":
      return "Couldn’t start the microphone";
    case "signin":
      return isCli(selection.provider)
        ? `Sign in to ${name} to use voice`
        : `Add a ${name} key to use voice`;
    case "selection":
      return "The provider changed in another tab. Reload to use voice.";
    case "unsupported":
      // OpenRouter transcribes only with one of its listed transcription models.
      return selection.provider === "openrouter"
        ? "Select an OpenRouter transcription model to use voice."
        : `${name} can’t transcribe audio. Switch provider to use voice.`;
    case "no-speech":
      return "Didn’t catch that. Try again.";
    case "too-large":
      return "That recording is too long. Keep it under a minute.";
    case "format":
      return "This browser records audio in a format voice can’t use.";
    case "timeout":
      return "Transcription took too long. Try again.";
    case "failed":
      return "Couldn’t transcribe that. Try again.";
  }
}

// Each provider is a different recipient, so each gets its own first notice.
function firstUse(provider: string) {
  const key = noticeKey + ":" + provider;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch {
    // Without storage the note shows every time, which errs toward disclosure.
  }
  return true;
}

// The same test as the workspace's shortcut guard.
function dialogOpen() {
  return Array.from(
    document.querySelectorAll("[role=dialog],[role=alertdialog]"),
  ).some(
    (panel) => !panel.hasAttribute("data-closed") && panel.checkVisibility(),
  );
}

function release(s: Session) {
  window.clearInterval(s.meter);
  window.clearTimeout(s.limit);
  s.stream?.getTracks().forEach((track) => track.stop());
  void s.context?.close().catch(() => {});
  s.context = undefined;
}

function end(s: Session | null) {
  if (!s) return;
  s.discard = true;
  s.controller.abort();
  if (s.recorder && s.recorder.state !== "inactive") s.recorder.stop();
  release(s);
}

// The body names the failure; a bare status (such as a proxy's) still maps.
function failure(status: number, code: unknown): VoiceIssue {
  const found =
    failures.find((entry) => entry === code) ??
    failures.find((entry) => voiceStatus[entry] === status) ??
    "failed";
  return found === "too-short" ? "no-speech" : found;
}

async function transcribe(
  audio: Blob,
  selection: Selection,
  signal: AbortSignal,
): Promise<{ text: string } | { error: VoiceIssue }> {
  if (!voiceProvider(selection.provider)) return { error: "unsupported" };
  if (!voiceType(audio.type)) return { error: "format" };
  if (audio.size < minVoiceBytes) return { error: "no-speech" };
  if (audio.size > maxVoiceBytes) return { error: "too-large" };
  const response = await fetch("/api/transcribe", {
    method: "POST",
    headers: {
      "X-What-If": "1",
      "Content-Type": audio.type,
      "X-Voice-Provider": selection.provider,
      "X-Voice-Model": selection.model,
    },
    body: audio,
    signal,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) return { error: failure(response.status, body.error) };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  return text ? { text: text.slice(0, maxTranscript) } : { error: "no-speech" };
}

// Recording stays in the browser until Stop; only then is the clip sent once
// to the selected provider. Levels go to subscribers so the editor never
// re-renders while the meter moves.
export function useVoiceInput(
  selection: Selection,
  field: RefObject<HTMLTextAreaElement | null>,
  onText: (text: string) => void,
  busy = false,
) {
  const [state, setState] = useState<VoiceState>({ phase: "idle" });
  const session = useRef<Session | null>(null);
  const listeners = useRef(new Set<(level: number) => void>());
  const latest = useRef({ selection, onText });
  useEffect(() => {
    latest.current = { selection, onText };
  });
  // Clearing the ref lets a pending start() see the end and lets a remount
  // (such as Fast Refresh) record again.
  useEffect(
    () => () => {
      end(session.current);
      session.current = null;
    },
    [],
  );

  function meter(s: Session, stream: MediaStream) {
    try {
      const context = new AudioContext();
      // Stored first so release() closes it even if wiring the source throws.
      s.context = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      if (context.state === "suspended") void context.resume();
      const samples = new Uint8Array(analyser.fftSize);
      s.meter = window.setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
        listeners.current.forEach((listen) => listen(level));
      }, 80);
    } catch {
      // The meter is decorative. Recording continues without it.
    }
  }

  async function finish(s: Session) {
    release(s);
    if (s.discard || session.current !== s) return;
    // A recorder also stops on its own when the microphone disconnects.
    setState({ phase: "transcribing" });
    const type = s.recorder?.mimeType || formats[0];
    const timer = window.setTimeout(
      () => s.controller.abort("timeout"),
      patience,
    );
    let result: { text: string } | { error: VoiceIssue };
    try {
      result = await transcribe(
        new Blob(s.chunks, { type }),
        latest.current.selection,
        s.controller.signal,
      );
    } catch {
      result = {
        error: s.controller.signal.reason === "timeout" ? "timeout" : "failed",
      };
    } finally {
      window.clearTimeout(timer);
    }
    if (session.current !== s) return;
    session.current = null;
    if ("error" in result) {
      setState({ phase: "error", error: result.error });
      return;
    }
    setState({ phase: "idle", added: true });
    latest.current.onText(result.text);
  }

  async function start() {
    if (session.current) return;
    const s: Session = { chunks: [], controller: new AbortController() };
    session.current = s;
    setState({ phase: "starting" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      s.stream = stream;
      if (session.current !== s || s.discard) return release(s);
      const mimeType = formats.find((f) => MediaRecorder.isTypeSupported(f));
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      s.recorder = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size) s.chunks.push(e.data);
      };
      recorder.onstop = () => void finish(s);
      recorder.start();
      meter(s, stream);
      s.limit = window.setTimeout(stop, longest);
      setState({
        phase: "recording",
        since: Date.now(),
        first: firstUse(latest.current.selection.provider),
      });
    } catch (e) {
      release(s);
      if (session.current !== s || s.discard) return;
      session.current = null;
      const denied =
        e instanceof DOMException &&
        (e.name === "NotAllowedError" || e.name === "SecurityError");
      setState({
        phase: "error",
        error: denied ? "permission" : "microphone",
      });
    }
  }

  function stop() {
    const recorder = session.current?.recorder;
    if (recorder?.state !== "recording") return;
    setState({ phase: "transcribing" });
    recorder.stop();
  }

  function cancel() {
    end(session.current);
    session.current = null;
    setState({ phase: "idle" });
  }

  function subscribe(listen: (level: number) => void) {
    listeners.current.add(listen);
    return () => {
      listeners.current.delete(listen);
    };
  }

  // Capture runs before the editor's Enter-to-send and the workspace's Escape.
  // An open dialog keeps its own keys. A failure notice takes Escape only from
  // the editor or itself and never from Interrupt while a reply generates.
  const { phase } = state;
  useEffect(() => {
    if (phase === "idle") return;
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || dialogOpen()) return;
      const typing = e.target === field.current || e.target === document.body;
      const notice =
        e.target instanceof Element &&
        !!e.target.closest("[data-voice-notice]");
      if (
        e.key === "Escape" &&
        !document.querySelector("[role=menu], [role=listbox]") &&
        (phase !== "error" || ((typing || notice) && !busy))
      )
        cancel();
      else if (e.key === "Enter" && phase === "recording" && typing) stop();
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  return { state, start, stop, cancel, subscribe };
}
