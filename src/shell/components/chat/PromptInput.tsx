/* Adapted from ibelick/prompt-kit, components/prompt-kit/prompt-input.tsx
   and prompt-suggestion.tsx @ 5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a.
   MIT, see LICENSE.composer. */
"use client";

import { ArrowUpRight } from "lucide-react";
import { useLayoutEffect, type RefObject } from "react";
import { FollowUpItem } from "@/visuals/FollowUpItem";
import { cn } from "@/shell/lib/utils";
import { Textarea } from "../ui/textarea";

export function PromptInputTextarea({
  chat,
  textareaRef,
  compact,
  value,
  setValue,
  enterToSend,
  waiting,
  onSubmit,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  chat?: boolean;
  compact: boolean;
  value: string;
  setValue: (value: string) => void;
  enterToSend: boolean;
  waiting: boolean;
  onSubmit: (value: string) => void;
}) {
  // The browser sizes the editor where field-sizing is supported. Older
  // WebViews and Safari need Prompt Kit's scroll-height measurement instead.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    const adjustHeight = () => {
      el.style.height = "auto";
      if (!compact && value) el.style.height = el.scrollHeight + "px";
    };
    adjustHeight();
    let width = el.clientWidth;
    const resize = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      adjustHeight();
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [value, compact, textareaRef]);

  return (
    <Textarea
      unstyled
      ref={textareaRef}
      rows={1}
      maxLength={500}
      aria-label={chat ? "Message Daykeel" : "Ask a follow-up"}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (
          e.key === "Enter" &&
          (enterToSend || e.ctrlKey || e.metaKey) &&
          !e.shiftKey &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          onSubmit(value);
        }
      }}
      className={cn(
        "block min-w-0 text-base sm:text-[15px] [&_textarea]:block [&_textarea]:resize-none [&_textarea]:bg-transparent [&_textarea]:placeholder:text-muted-foreground",
        compact
          ? "flex-1 [&_textarea]:h-11 [&_textarea]:overflow-hidden [&_textarea]:px-1 [&_textarea]:py-2.5 [&_textarea]:leading-6 [&_textarea]:placeholder:truncate"
          : "w-full [&_textarea]:max-h-[min(8rem,28dvh)] [&_textarea]:min-h-11! [&_textarea]:px-4 [&_textarea]:pt-3 sm:[&_textarea]:min-h-14! sm:[&_textarea]:pt-3.5",
      )}
      placeholder={
        chat
          ? compact
            ? "Ask anything…"
            : "Ask about your finances or describe a change…"
          : waiting
            ? "Preparing your tools…"
            : compact
              ? "Edit the plan…"
              : "Ask a follow-up or change a plan…"
      }
    />
  );
}

function highlightMatch(text: string, highlight: string) {
  const index = text.toLowerCase().indexOf(highlight);
  if (index === -1 || !highlight) return text;
  return (
    <>
      {text.slice(0, index)}
      <span className="font-medium text-foreground">
        {text.slice(index, index + highlight.length)}
      </span>
      {text.slice(index + highlight.length)}
    </>
  );
}

export function PromptSuggestions({
  suggestions,
  value,
  send,
}: {
  suggestions: string[];
  value: string;
  send: (question: string) => void;
}) {
  const highlight = value.trim().toLowerCase();
  const visible = suggestions.filter((text) =>
    text.toLowerCase().includes(highlight),
  );
  if (!visible.length) return null;

  return (
    <div
      key={visible[0]}
      role="group"
      aria-label="Suggested questions"
      className="mb-2 flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain px-0.5 py-px [scrollbar-width:none] @max-[540px]/composer-surface:mask-r-from-[calc(100%-1rem)] @max-[540px]/composer-surface:pe-5"
    >
      {visible.map((text) => (
        <FollowUpItem
          key={text}
          aria-label={text}
          text={highlightMatch(text, highlight)}
          className="snap-start max-sm:h-9 max-sm:[&_.decision-follow-up-item-icon]:hidden"
          icon={<ArrowUpRight className="size-3!" />}
          onClick={() => send(text)}
        />
      ))}
    </div>
  );
}
