/* Adapted from Thesys react-ui/src/components/Charts/CalendarHeatmap/
 * parts/{calendarMath,levelScale,CalendarCells,CalendarLegend} @ ddaec48.
 * MIT, see LICENSE.visuals. */
"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { amount, type Series } from "./shared";

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const week = ["M", "T", "W", "T", "F", "S", "S"];
const levels = [
  "bg-foreground/5",
  "bg-info/25",
  "bg-info/50",
  "bg-info/75",
  "bg-info",
];
function level(value: bigint, max: bigint) {
  return value <= 0n
    ? 0
    : value * 4n > max * 3n
      ? 4
      : value * 2n > max
        ? 3
        : value * 4n > max
          ? 2
          : 1;
}

export function Heatmap({ rows, onDay }: Series) {
  const [picked, select] = useState<string>();
  const [hover, point] = useState<string>();
  const months = Array.from(
    new Set(rows.map((r) => r.date!.slice(0, 7))),
  ).sort();
  const selection = rows.find((r) => r.id === picked) ?? rows.at(-1)!;
  const month = selection.date!.slice(0, 7);
  const index = months.indexOf(month);
  const days = rows.filter((r) => r.date!.slice(0, 7) === month);
  const active = days.find((r) => r.id === hover) ?? selection;
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const length = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  // Keep thresholds fixed when comparing two months. Never fabricate spending
  // for a day that has no source entry.
  const max = rows.reduce((m, r) => (r.value > m ? r.value : m), 0n);
  function step(dir: number) {
    const next = rows.find((r) => r.date!.slice(0, 7) === months[index + dir]);
    if (next) {
      select(next.id);
      point(undefined);
    }
  }
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{monthFormat.format(first)}</span>
        {months.length > 1 && (
          <div className="flex items-center gap-1">
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={!index}
              aria-label="Previous active month"
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={index === months.length - 1}
              aria-label="Next active month"
              onClick={() => step(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>
      <div
        className="grid min-w-0 grid-cols-7 gap-1 text-center text-[11px]"
        onPointerLeave={() => point(undefined)}
      >
        {week.map((d, i) => (
          <span aria-hidden key={i} className="text-muted-foreground">
            {d}
          </span>
        ))}
        {Array.from({ length }, (_, i) => {
          const row = days.find((d) => Number(d.date!.slice(-2)) === i + 1);
          const position =
            i === 0 ? { gridColumnStart: offset + 1 } : undefined;
          if (!row)
            return (
              <span
                key={i}
                aria-hidden
                className="grid h-7 place-items-center rounded-sm bg-foreground/5 text-muted-foreground pointer-coarse:h-9"
                style={position}
              >
                {i + 1}
              </span>
            );
          return (
            <Button
              key={i}
              size="compact"
              variant="ghost"
              className={
                "relative isolate h-7 min-w-0 px-0 text-xs font-medium pointer-coarse:h-9 pointer-coarse:after:min-h-0 pointer-coarse:after:min-w-0 " +
                (active.id === row.id ? "ring-1 ring-ring" : "")
              }
              style={position}
              aria-label={
                i + 1 + " " + monthFormat.format(first) + ", " + amount(row)
              }
              aria-pressed={selection.id === row.id}
              onPointerEnter={() => point(row.id)}
              onFocus={() => point(row.id)}
              onBlur={() => point(undefined)}
              onClick={() => select(row.id)}
            >
              <span
                className={
                  "absolute inset-0 -z-10 rounded-sm " +
                  levels[level(row.value, max)]
                }
              />
              <span className="rounded-sm bg-card/95 px-1 text-foreground">
                {i + 1}
              </span>
            </Button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {onDay && active.day !== undefined ? (
            <Button
              size="xs"
              variant="ghost-muted"
              className="px-0 text-xs"
              onClick={() => onDay(active.day!)}
            >
              {active.label}
              <ArrowUpRight className="size-3" />
            </Button>
          ) : (
            <span>{active.label}</span>
          )}
          <span className="font-medium wrap-anywhere">{amount(active)}</span>
        </div>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          Less
          {levels.map((c) => (
            <span key={c} aria-hidden className={"size-2 rounded-[2px] " + c} />
          ))}
          More
        </span>
      </div>
    </>
  );
}
