/* Adapted from Thesys packages/libraries/dashboard/src/components/filters/
 * RangeCalendar/index.tsx @ ddaec48. Copyright (c) 2011-2024 Thesys Inc.
 * MIT, see LICENSE.visuals. Single-day selection with future charges in UTC. */
"use client";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dateLabel, dayNumber, isoDay } from "@/lib/transactions";
import { Button } from "@/shell/components/ui/button";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function RenewalCalendar({
  selected,
  today,
  charges,
  onPick,
}: {
  selected: string;
  today: string;
  charges: Map<string, number>;
  onPick: (day: string) => void;
}) {
  const month = selected.slice(0, 7);
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current
      ?.querySelector<HTMLElement>('[data-day="' + selected + '"]')
      ?.focus();
  }, [selected]);

  const first = new Date(month + "-01");
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const days = Array.from(
    { length: count },
    (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
  );
  const shiftMonth = (by: number) => {
    const date = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + by, 1),
    );
    const start = date.toISOString().slice(0, 10);
    const next =
      [...charges.keys()].find((day) => day.startsWith(start.slice(0, 7))) ??
      start;
    onPick(next);
  };
  const title = first.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[
      event.key
    ];
    if (!step) return;
    event.preventDefault();
    const next = isoDay(dayNumber(selected) + step);
    if (next < "1900-01-01" || next > "2199-12-31") return;
    moveFocus.current = true;
    onPick(next);
  };
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2">
        <span className="grow text-sm font-medium">{title}</span>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label="Previous month"
          disabled={month === "1900-01"}
          onClick={() => shiftMonth(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost-muted"
          aria-label="Next month"
          disabled={month === "2199-12"}
          onClick={() => shiftMonth(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <div
        className="grid grid-cols-7 gap-0.5 text-center text-xs tabular-nums"
        role="group"
        aria-label={title}
        ref={grid}
        onKeyDown={onKey}
      >
        {WEEKDAYS.map((name) => (
          <span key={name} className="py-1 text-muted-foreground" aria-hidden>
            {name}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={i} />
        ))}
        {days.map((day) => {
          const n = charges.get(day) ?? 0;
          return (
            <button
              type="button"
              key={day}
              className="relative h-8 cursor-pointer rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-due:bg-info/10 data-due:font-medium data-due:text-info-foreground data-today:ring-1 data-today:ring-inset data-today:ring-ring aria-pressed:bg-primary! aria-pressed:text-primary-foreground! pointer-coarse:h-9"
              data-day={day}
              data-today={day === today ? "" : undefined}
              data-due={n ? "" : undefined}
              aria-pressed={day === selected}
              aria-label={
                dateLabel(dayNumber(day), true) +
                " · " +
                n +
                (n === 1 ? " charge" : " charges")
              }
              tabIndex={day === selected ? 0 : -1}
              onClick={() => onPick(day)}
            >
              {Number(day.slice(8))}
              {n > 0 && (
                <span
                  aria-hidden
                  className="absolute bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5"
                >
                  {Array.from({ length: Math.min(3, n) }, (_, i) => (
                    <span key={i} className="size-1 rounded-full bg-current" />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
