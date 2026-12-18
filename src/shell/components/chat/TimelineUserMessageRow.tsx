/* Adapted from T3 Tools Inc. chat/TimelineUserMessageRow.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
import { CheckIcon, CopyIcon, PencilIcon, CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { ActionButton } from "../ui/action-button";

// MessageCopyButton.tsx, with text-only clipboard feedback.
function MessageCopyButton({ text }: { text: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2200);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <ActionButton
      type="button"
      size="icon-xs"
      aria-label={
        result === "copied"
          ? "Copied"
          : result === "failed"
            ? "Copy failed"
            : "Copy question"
      }
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setResult("copied");
        } catch {
          setResult("failed");
        }
      }}
    >
      {result === "copied" ? (
        <CheckIcon className="size-3 text-primary" />
      ) : result === "failed" ? (
        <CircleAlert className="size-3 text-error" />
      ) : (
        <CopyIcon className="size-3" />
      )}
    </ActionButton>
  );
}

export function TimelineUserMessageRow({
  question,
  onEdit,
}: {
  question: string;
  onEdit: (question: string) => void;
}) {
  return (
    <div className="group flex flex-row-reverse items-center gap-2">
      <div
        className="relative min-w-0 max-w-[80%] rounded-2xl bg-message px-3 py-2 text-message-foreground"
        data-user-message-bubble=""
      >
        <div className="relative" data-user-message-body="true">
          <h1 className="text-[15px] leading-relaxed wrap-anywhere whitespace-pre-wrap">
            {question}
          </h1>
        </div>
      </div>
      <div className="flex max-w-[80%] items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 max-sm:opacity-100">
        <ActionButton
          size="icon-xs"
          aria-label="Edit question"
          onClick={() => onEdit(question)}
        >
          <PencilIcon className="size-3" />
        </ActionButton>
        <MessageCopyButton key={question} text={question} />
      </div>
    </div>
  );
}
