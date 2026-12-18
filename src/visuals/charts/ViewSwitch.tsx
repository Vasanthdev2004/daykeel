/* Adapted from Thesys, packages/libraries/dashboard/src/components/shared/ViewSwitch/ViewSwitch.tsx @ ddaec48. MIT, see LICENSE.visuals. */
"use client";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { Button } from "@/shell/components/ui/button";
export type ViewSwitchProps<T extends string> = {
  label: string;
  options: { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Single-choice pills behave as a radio group: one Tab stop (the chosen
 * option), arrow keys and Home/End move the choice and focus with it.
 */
export function radioKeys<T extends string>(
  event: ReactKeyboardEvent,
  list: { value: T }[],
  current: T | undefined,
  choose: (value: T) => void,
) {
  const step = (
    { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<
      string,
      number
    >
  )[event.key];
  if (!step && event.key !== "Home" && event.key !== "End") return;
  event.preventDefault();
  if (!list.length) return;
  const index = Math.max(
    0,
    list.findIndex((option) => option.value === current),
  );
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? list.length - 1
        : (index + (step ?? 0) + list.length) % list.length;
  choose(list[next]!.value);
  event.currentTarget
    .querySelectorAll<HTMLElement>('[role="radio"]')
    [next]?.focus();
}

/**
 * A small segmented switch inside a chart, for two ways of reading the same numbers
 * (a funnel's step-to-step rates or its rates from the start; a cohort's percent or its people).
 * The kit's segmented control at the small size; arrow keys move the choice.
 */
export function ViewSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: ViewSwitchProps<T>) {
  return (
    <div
      className="decision-dashboard-segmented decision-dashboard-segmented-sm inline-flex items-center gap-0.5 rounded-lg bg-foreground/5 p-0.5"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => radioKeys(event, options, value, onChange)}
    >
      {options.map((option) => (
        <Button
          size="icon-xs"
          variant="ghost-muted"
          className="rounded-md aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-xs dark:aria-checked:bg-input/72"
          aria-label={option.label}
          title={option.label}
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          {option.icon ?? option.label}
        </Button>
      ))}
    </div>
  );
}
