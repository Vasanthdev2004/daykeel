/* Adapted from apps/web/src/components/chat/ComposerSpeechButton.tsx
   @ c4905e1. MIT, see LICENSE.shell. */
"use client";

import { Mic } from "lucide-react";
import { useEffect, useState } from "react";
import type { VoiceState } from "@/components/use-voice-input";
import { cn } from "@/shell/lib/utils";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  keepFocus,
  VoiceInputErrorPill,
  VoiceInputPill,
  VoicePillButton,
  VoiceWaveform,
} from "./VoiceInputPill";

/** The recording-stop square, the same shape as the composer's Interrupt glyph. */
export function StopGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      className="size-3 text-destructive"
    >
      <rect x="2" y="2" width="8" height="8" rx="1.5" />
    </svg>
  );
}

/**
 * The one dictation control: a mic that becomes Stop while it records and a
 * spinner while the microphone starts or the transcript is on its way. It
 * never moves or grows.
 */
export function ComposerSpeechButton({
  state,
  unavailable,
  holdToTalk,
  compact,
  className,
  onStart,
  onStop,
}: {
  state: VoiceState;
  /** Why voice can't run with the selected provider; the mic stays focusable to explain. */
  unavailable?: string;
  /** Holding Space also records. */
  holdToTalk?: boolean;
  compact?: boolean;
  className?: string;
  onStart(): void;
  onStop(): void;
}) {
  const { phase } = state;
  const idle = phase === "idle" || phase === "error";
  const recording = phase === "recording";
  const label = idle
    ? "Start voice input"
    : recording
      ? "Stop and transcribe"
      : phase === "starting"
        ? "Starting microphone…"
        : "Transcribing…";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            aria-busy={!idle && !recording ? true : undefined}
            aria-disabled={
              (idle && !!unavailable) || (!idle && !recording)
                ? true
                : undefined
            }
            onPointerDown={keepFocus}
            onClick={() => {
              if (recording) onStop();
              else if (idle && !unavailable) onStart();
            }}
            className={cn(
              "shrink-0",
              compact && "size-11",
              // The one-line composer keeps room for its editor on the
              // narrowest phones; typing expands it and brings the mic back.
              compact && idle && "@max-[340px]/composer-surface:hidden",
              className,
            )}
          />
        }
      >
        {idle ? (
          <Mic />
        ) : recording ? (
          <StopGlyph />
        ) : (
          <Spinner aria-hidden size="sm" />
        )}
      </TooltipTrigger>
      <TooltipPopup>
        {idle && unavailable ? (
          unavailable
        ) : recording ? (
          <>
            <div>Stop and transcribe (Enter)</div>
            <div>Esc discards the recording</div>
          </>
        ) : idle && holdToTalk ? (
          <>
            <div>Voice input</div>
            <div>Or hold Space to talk</div>
          </>
        ) : idle ? (
          "Voice input"
        ) : (
          label
        )}
      </TooltipPopup>
    </Tooltip>
  );
}

function Elapsed({ since }: { since: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - since) / 1000)),
      250,
    );
    return () => window.clearInterval(timer);
  }, [since]);
  return (
    <span
      data-voice-elapsed=""
      className="shrink-0 pe-2.5 text-sm text-muted-foreground tabular-nums"
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}

function announcement(
  state: VoiceState,
  message: string,
  note: string,
  release: string,
) {
  switch (state.phase) {
    case "idle":
      return state.added ? "Transcript added to your message." : "";
    case "starting":
      return "Starting microphone…";
    case "recording":
      return (
        (state.key
          ? `Recording. ${release}, or press Escape to discard.`
          : "Recording. Press Enter to transcribe or Escape to discard.") +
        (state.first ? " " + note : "")
      );
    case "transcribing":
      return "Transcribing…";
    case "error":
      return message;
  }
}

/**
 * What dictation has to say while its control stays put: the live level and
 * elapsed time with Cancel, the transcription wait, or a failure and how to
 * recover. It floats above the composer so the editor never shifts.
 */
export function ComposerSpeechNotice({
  state,
  message,
  provider,
  settings,
  release,
  subscribe,
  onRetry,
  onSettings,
  onCancel,
}: {
  state: VoiceState;
  message: string;
  provider: string;
  /** The error is fixed in provider settings rather than by recording again. */
  settings: boolean;
  /** What letting go of Space does, shown while a held Space records. */
  release: string;
  subscribe: (listen: (level: number) => void) => () => void;
  onRetry(): void;
  onSettings(): void;
  onCancel(): void;
}) {
  // Daykeel can promise only its own handling; the provider's policy governs the rest.
  const note = `Audio goes to ${provider} for transcription under its data policy. Daykeel doesn’t keep a copy.`;
  const content =
    state.phase === "recording" ? (
      <VoiceInputPill note={state.first ? note : undefined}>
        <VoicePillButton
          label="Cancel voice input"
          hint="Discard recording (Esc)"
          onClick={onCancel}
        />
        {/* The waveform narrows first so the instruction stays whole. */}
        {state.key && (
          <span
            data-voice-release=""
            className="shrink-0 text-sm whitespace-nowrap text-muted-foreground"
          >
            {release}
          </span>
        )}
        <VoiceWaveform subscribe={subscribe} />
        <Elapsed since={state.since} />
      </VoiceInputPill>
    ) : state.phase === "transcribing" ? (
      <VoiceInputPill>
        <VoicePillButton
          label="Cancel voice input"
          hint="Cancel (Esc)"
          onClick={onCancel}
        />
        <Spinner aria-hidden size="sm" tone="muted" className="shrink-0" />
        <span className="pe-3 text-sm text-muted-foreground">
          Transcribing…
        </span>
      </VoiceInputPill>
    ) : state.phase === "error" ? (
      <VoiceInputErrorPill
        message={message}
        quiet={state.error === "no-speech" || state.brief}
        action={
          settings
            ? "Providers"
            : state.error === "selection"
              ? undefined
              : "Try again"
        }
        onAction={settings ? onSettings : onRetry}
        onDismiss={onCancel}
      />
    ) : null;
  return (
    <>
      <span className="sr-only" aria-live="polite">
        {announcement(state, message, note, release)}
      </span>
      {content && (
        <div
          data-voice-notice=""
          className="absolute end-0 bottom-full z-20 mb-2 w-max max-w-[min(22rem,100%)]"
        >
          {content}
        </div>
      )}
    </>
  );
}
