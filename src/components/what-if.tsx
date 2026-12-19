"use client";

import { useMemo, useState } from "react";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { Slider } from "@/shell/components/ui/slider";
import { Kpis } from "@/visuals/charts/Kpis";
import type { NextStep, WhatIf as Dial } from "../lib/agent-answers";
import { formatAmount } from "../lib/currencies";
import { dateLabel } from "../lib/transactions";
import { useWork } from "./context";

const W = 320;
const H = 72;

/** A dial under an answer. Dragging it redraws the plan's balance line and
 * its lowest day from figures worked out on this device: no model call, and
 * no change to the plan. "Review this change" opens the same approval card
 * as a typed request. */
export function WhatIf({
  dials,
  onReview,
}: {
  dials: Dial[];
  onReview: (step: NextStep) => void;
}) {
  const { l, f } = useWork();
  const [which, pick] = useState(dials[0]?.id);
  const [chosen, choose] = useState<Partial<Record<Dial["id"], number>>>({});
  const dial = dials.find((d) => d.id === which) ?? dials[0];
  // One scale for every position, so the line moves and the axis stays put.
  const scale = useMemo(() => {
    if (!dial) return null;
    let lo = Number(l.reserve);
    let hi = lo;
    let first = Infinity;
    let last = -Infinity;
    for (const point of dial.points)
      for (const { day, balance } of point.series) {
        const n = Number(balance);
        if (n < lo) lo = n;
        if (n > hi) hi = n;
        if (day < first) first = day;
        if (day > last) last = day;
      }
    const span = hi - lo || 1;
    const days = last - first || 1;
    return {
      x: (day: number) => ((day - first) / days) * W,
      y: (n: number | bigint) => H - 6 - ((Number(n) - lo) / span) * (H - 12),
      last,
    };
  }, [dial, l.reserve]);
  if (!dial || !scale) return null;

  const start = dial.current >= 0 ? dial.current : 0;
  const index = Math.min(chosen[dial.id] ?? start, dial.points.length - 1);
  const point = dial.points[index];
  const now = index === dial.current;
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const when = (day: number) =>
    l.space === "Personal" ? dateLabel(day, true) : "Mar " + day;
  const line =
    point.series
      .map(({ day, balance }, i) =>
        i
          ? "H" + scale.x(day).toFixed(1) + "V" + scale.y(balance).toFixed(1)
          : "M" + scale.x(day).toFixed(1) + " " + scale.y(balance).toFixed(1),
      )
      .join("") +
    "H" +
    scale.x(scale.last).toFixed(1);
  const tone = point.safe ? "var(--mint)" : "var(--red)";

  return (
    <Card title="What if" badge="Try it" className="my-3" data-what-if="">
      <div className="space-y-4">
        {dials.length > 1 && (
          <div
            role="group"
            aria-label="What to change"
            className="flex flex-wrap gap-2"
          >
            {dials.map((d) => (
              <Button
                key={d.id}
                size="xs"
                variant={d.id === dial.id ? "secondary" : "outline"}
                aria-pressed={d.id === dial.id}
                data-dial={d.id}
                onClick={() => pick(d.id)}
              >
                {d.name}
              </Button>
            ))}
          </div>
        )}
        <div
          aria-live="polite"
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
        >
          <p
            className="text-lg font-medium tabular-nums"
            data-what-if-value=""
          >
            {point.step.label}
          </p>
          <p
            className="text-sm font-medium tabular-nums"
            style={{ color: tone }}
            data-what-if-verdict=""
          >
            {point.safe
              ? "Keeps the " + money(l.reserve) + " reserve"
              : money(point.gap) + " short of the reserve"}
          </p>
        </div>
        <div>
          {/* Every position at a glance: where the reserve holds and where it breaks. */}
          <div
            aria-hidden
            className="mx-2 flex h-1.5 gap-px overflow-hidden rounded-full"
            data-what-if-strip=""
          >
            {dial.points.map((p, i) => (
              <span
                key={i}
                className="flex-1"
                style={{
                  background: p.safe ? "var(--mint)" : "var(--red)",
                  opacity: i === index ? 1 : 0.4,
                }}
              />
            ))}
          </div>
          <Slider
            label={dial.name}
            value={index}
            min={0}
            max={dial.points.length - 1}
            step={1}
            marker={
              dial.current >= 0
                ? { value: dial.current, label: "Now" }
                : undefined
            }
            format={(v) => dial.points[Math.round(v)]?.label ?? ""}
            onChange={(v) =>
              choose((all) => ({ ...all, [dial.id]: Math.round(v) }))
            }
          />
        </div>
        <svg
          aria-hidden
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-18 w-full overflow-visible"
          data-what-if-chart=""
        >
          <path
            d={`M0 ${scale.y(l.reserve).toFixed(1)}H${W}`}
            fill="none"
            stroke="var(--mint)"
            strokeWidth="1"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={line}
            fill="none"
            className="stroke-primary"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            cx={scale.x(point.lowDay)}
            cy={scale.y(point.low)}
            r="3.5"
            fill={tone}
          />
        </svg>
        <Kpis
          items={[
            {
              label: "Projected low",
              value: money(point.low),
              hint: when(point.lowDay),
              tone: point.safe ? "good" : "bad",
            },
            {
              label: "Closing balance",
              value: money(point.final),
              hint:
                !f.blocked && f.final !== point.final
                  ? "Was " + money(f.final)
                  : undefined,
            },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <p className="text-xs text-muted-foreground">
            Worked out on this device. Nothing changes until you approve.
          </p>
          <Button
            size="sm"
            disabled={now}
            data-what-if-review=""
            onClick={() => onReview(point.step)}
          >
            {now
              ? "Your plan now"
              : point.step.test
                ? "Open stress test"
                : "Review this change"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
