/* Adapted from apps/web/src/components/chat/VoiceInputPill.tsx and
   VoiceInputErrorPill.tsx @ c4905e1. MIT, see LICENSE.shell. */
"use client";

import { CircleAlert, X } from "lucide-react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { cn } from "@/shell/lib/utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const barCount = 24;
const barIds = Array.from({ length: barCount }, (_, index) => String(index));
const restScale = 0.2;

export const keepFocus = (event: PointerEvent) => event.preventDefault();

// Bars are styled directly as levels arrive, so the meter never re-renders.
export function VoiceWaveform({
  subscribe,
}: {
  subscribe: (listen: (level: number) => void) => () => void;
}) {
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const bars = useRef<Array<HTMLSpanElement | null>>([]);
  const levels = useRef(Array<number>(barCount).fill(0));
  useEffect(() => {
    if (still) return;
    return subscribe((level) => {
      const history = levels.current;
      history.copyWithin(0, 1);
      history[barCount - 1] = level;
      bars.current.forEach((bar, index) => {
        if (!bar) return;
        bar.style.opacity = String(0.3 + history[index] * 0.55);
        bar.style.transform = `scaleY(${Math.max(restScale, history[index])})`;
      });
    });
  }, [still, subscribe]);

  return (
    <div
      aria-hidden
      data-voice-waveform=""
      className="flex h-4 w-24 min-w-0 items-center justify-end gap-0.5 overflow-hidden"
    >
      {barIds.map((id, index) => (
        <span
          key={id}
          ref={(bar) => {
            bars.current[index] = bar;
          }}
          className="h-full w-0.5 shrink-0 origin-center rounded-full bg-foreground opacity-35 transition-[transform,opacity] duration-100 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleY(${still ? 0.4 : restScale})` }}
        />
      ))}
    </div>
  );
}

/**
 * The capsule every dictation state renders in. Its row matches the composer's
 * send button; a note adds a second line and rounds the corners less.
 */
export function VoiceInputPill({
  children,
  tone = "default",
  note,
}: {
  children: ReactNode;
  tone?: "default" | "error";
  note?: string;
}) {
  // The capsule tints are translucent; the popover backing keeps text under it hidden.
  return (
    <div className="rounded-[1.125rem] bg-popover shadow-lg">
      <div
        data-slot="voice-input-pill"
        className={cn(
          "flex min-w-0 flex-col rounded-[inherit] ring-1 ring-inset",
          tone === "error"
            ? "bg-destructive/6 text-destructive ring-destructive/24"
            : "bg-muted/48 ring-border",
        )}
      >
        <div className="flex min-h-9 min-w-0 items-center gap-1.5 p-0.5 sm:min-h-8">
          {children}
        </div>
        {note && (
          <p className="px-3 pb-2 text-xs text-balance text-muted-foreground">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}

export function VoicePillButton({
  label,
  hint,
  onClick,
}: {
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm-pill"
            variant="ghost"
            aria-label={label}
            onPointerDown={keepFocus}
            onClick={onClick}
            className="shrink-0"
          />
        }
      >
        <X />
      </TooltipTrigger>
      <TooltipPopup>{hint}</TooltipPopup>
    </Tooltip>
  );
}

export function VoiceInputErrorPill({
  message,
  quiet,
  action,
  onAction,
  onDismiss,
}: {
  message: string;
  quiet?: boolean;
  action?: string;
  onAction(): void;
  onDismiss(): void;
}) {
  return (
    <VoiceInputPill tone={quiet ? "default" : "error"}>
      <VoicePillButton
        label="Dismiss voice input error"
        hint="Dismiss (Esc)"
        onClick={onDismiss}
      />
      <span
        data-voice-error=""
        className={cn(
          "flex min-w-0 items-center gap-1.5 py-1 text-sm leading-snug",
          quiet ? "text-muted-foreground" : "font-medium",
        )}
      >
        {!quiet && <CircleAlert aria-hidden className="size-3.5 shrink-0" />}
        {message}
      </span>
      {action ? (
        <Button
          type="button"
          size="sm-pill"
          variant="outline"
          onPointerDown={keepFocus}
          onClick={onAction}
          className="ms-auto shrink-0"
        >
          {action}
        </Button>
      ) : (
        <span aria-hidden className="w-1.5 shrink-0" />
      )}
    </VoiceInputPill>
  );
}
