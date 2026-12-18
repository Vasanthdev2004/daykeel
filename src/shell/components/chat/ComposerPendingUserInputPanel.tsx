/* Adapted from apps/web/src/components/chat/ComposerPendingUserInputPanel.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useEffect } from "react";
import { Kbd } from "../ui/kbd";
import { cn } from "../../lib/utils";

type Option = {
  label: string;
  description: string;
  selected?: boolean;
  onSelect?: () => void;
};

export function ComposerPendingUserInputPanel({
  label,
  options,
}: {
  label: string;
  options: Option[];
}) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        document.querySelector("article.finance[inert]") ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      )
        return;
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.isContentEditable ||
        (target !== document.body && !target.closest("article.finance")) ||
        target.closest(
          'input,textarea,select,[role="slider"],[role="dialog"],[aria-modal="true"],[role="menu"],[role="combobox"],[data-slot$="popup"]',
        )
      )
        return;
      const digit = Number.parseInt(event.key, 10);
      if (Number.isNaN(digit) || digit < 1 || digit > 9) return;
      const option = options[digit - 1];
      if (!option?.onSelect) return;
      event.preventDefault();
      if (!event.repeat) option.onSelect();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [options]);
  return (
    <div role="group" aria-label={label} className="-mx-2 -my-1.5 sm:-mx-1.5">
      {options.map((option, index) => {
        const isSelected = !!option.selected;
        const className = cn(
          "text-left pe-2",
          "group flex w-full items-start gap-2.5 rounded-md bg-transparent py-1.5 ps-2 sm:ps-1.5 outline-none transition-colors duration-150 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/25",
          isSelected
            ? "text-foreground"
            : "text-foreground/70 hover:bg-muted/30",
          !option.onSelect && !isSelected && "opacity-50 cursor-not-allowed",
          option.onSelect && "cursor-pointer",
        );
        // The h-5 slots match the label's line box, so the indicator and shortcut stay on its first line.
        const content = (
          <>
            <span className="pointer-events-none flex h-5 shrink-0 items-center">
              <OptionRadio checked={isSelected} />
            </span>
            <div className="min-w-0 flex-1 flex flex-col gap-0.5">
              <span className="text-sm font-medium" dir="auto">
                {option.label}
              </span>
              {option.description && option.description !== option.label ? (
                <span className="text-muted-foreground text-xs" dir="auto">
                  {option.description}
                </span>
              ) : null}
            </div>
            {option.onSelect && index < 9 ? (
              <span className="hidden h-5 min-w-7 sm:flex shrink-0 items-center justify-end sm:min-w-6">
                <Kbd>{index + 1}</Kbd>
              </span>
            ) : null}
          </>
        );
        return (
          <div key={option.label}>
            <button
              type="button"
              aria-pressed={isSelected}
              disabled={!option.onSelect}
              onClick={option.onSelect}
              className={className}
            >
              {content}
            </button>
          </div>
        );
      })}
    </div>
  );
}
function OptionRadio({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border border-foreground/55 bg-background not-dark:bg-clip-padding sm:size-4 dark:bg-input/32",
        checked ? "shadow-none" : "shadow-xs/5",
      )}
    >
      {checked ? (
        <span className="-inset-px absolute flex items-center justify-center rounded-full bg-primary before:size-2 before:rounded-full before:bg-primary-foreground sm:before:size-1.5 forced-colors:bg-[Highlight]" />
      ) : null}
    </span>
  );
}
