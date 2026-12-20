/* Adapted from Thesys react-ui/src/components/Charts/shared/cartesian/
 * LineDotCrosshair.tsx, AreaChart/parts and dashboard relationships/Scatter
 * @ ddaec48 and apps/web/src/
 * components/usage/UsageProviderChart.tsx @ 0cf50e1. MIT, see
 * LICENSE.visuals and LICENSE.shell. */
"use client";
import { useId, useState, type PointerEvent } from "react";
import { scaleLinear } from "d3-scale";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import {
  ReserveLine,
  seriesColors,
} from "@/shell/components/usage/UsageProviderChart";
import { useChartTouch } from "@/visuals/charts/useChartTouch";
import { AreaSeries, LineSeries } from "@/visuals/charts/AreaSeries";
import { amount, extent, type Series } from "./shared";

const width = 500;
const height = 146;

export function Trend({
  rows,
  kind,
  onDay,
  reserve,
}: Series & { kind: "scatter" | "line" | "area"; reserve?: bigint }) {
  const scatter = kind === "scatter";
  const id = useId();
  const [selection, select] = useState<string>();
  const [hover, point] = useState<number>();
  const count = rows.length;
  const changed =
    !scatter &&
    rows.some((r) => r.previous !== undefined && r.value !== r.previous);
  const {
    low,
    high,
    x: level,
  } = extent(
    rows
      .flatMap((r) => (changed ? [r.value, r.previous ?? r.value] : [r.value]))
      .concat(reserve ?? 0n),
  );
  const dated = rows.every(
    (row, i) => row.day !== undefined && (!i || row.day >= rows[i - 1].day!),
  );
  const time = (i: number) => (dated ? rows[i].day! : i);
  const start = time(0),
    end = time(count - 1);
  const xScale = scaleLinear().domain([start, end]).range([0, width]);
  const zero = level(0n);
  const yScale = scaleLinear()
    .domain([-zero, 1 - zero])
    .range([height, 0]);
  const points = rows.map((r, i) => ({
    day: time(i),
    value: level(r.value) - zero,
  }));
  const saved = rows.findIndex((r) => r.id === selection);
  const active =
    hover !== undefined && hover < count
      ? hover
      : saved < 0
        ? count - 1
        : saved;
  const row = rows[active];
  const label = scatter && row.date ? row.label + " · " + row.date : row.label;
  const left = (xScale(time(active)) / width) * 100 + "%";
  const top = (v: bigint) => (1 - level(v)) * 100 + "%";
  const ticks =
    high === low
      ? [low]
      : [
          high,
          ...(low < 0n && high > 0n && level(0n) > 0.2 && level(0n) < 0.8
            ? [0n]
            : []),
          low,
        ];
  function nearest(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const at = xScale.invert(((e.clientX - box.left) * width) / box.width);
    let n = 0;
    if (scatter) {
      let best = Infinity;
      for (let i = 0; i < count; i++) {
        const x = (xScale(time(i)) * box.width) / width;
        const y = (1 - level(rows[i].value)) * box.height;
        const distance =
          (x + box.left - e.clientX) ** 2 + (y + box.top - e.clientY) ** 2;
        if (distance < best) {
          best = distance;
          n = i;
        }
      }
      return n;
    }
    while (n < count - 1 && (time(n) + time(n + 1)) / 2 < at) n++;
    return n;
  }
  const touch = useChartTouch((event) => select(rows[nearest(event)].id));
  return (
    <div className="space-y-3">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="text-base font-medium tracking-tight wrap-anywhere">
            {amount(row)}
          </span>
          {onDay && row.day !== undefined ? (
            <Button
              size="xs"
              variant="ghost-muted"
              className="h-auto max-w-full min-w-0 gap-1 px-1 py-1 text-left text-xs whitespace-normal wrap-anywhere"
              onClick={() => onDay(row.day!)}
            >
              {label}
              <ArrowUpRight aria-hidden className="size-3" />
            </Button>
          ) : (
            <span className="text-muted-foreground wrap-anywhere">{label}</span>
          )}
        </div>
        {changed && row.previous !== undefined && (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground wrap-anywhere">
            <span
              aria-hidden
              className="w-4 border-t border-dashed border-current"
            />{" "}
            Original {amount(row, row.previous)}
          </span>
        )}
      </div>
      <div className="grid grid-cols-[fit-content(32%)_minmax(0,1fr)] gap-x-2 gap-y-2 px-1 pt-1">
        <div
          aria-hidden
          className="relative text-right text-[11px] text-muted-foreground"
        >
          {ticks.map((v) => (
            <div
              key={String(v)}
              className="-translate-y-1/2 wrap-anywhere"
              style={{ position: "absolute", right: 0, top: top(v) }}
            >
              {amount(row, v)}
            </div>
          ))}
          <span className="invisible block truncate">
            {
              ticks
                .map((v) => amount(row, v))
                .sort((a, b) => b.length - a.length)[0]
            }
          </span>
        </div>
        <div
          role="slider"
          aria-label="Inspect chart values"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={active + 1}
          aria-valuetext={[
            label,
            amount(row),
            ...(changed && row.previous !== undefined
              ? ["Original " + amount(row, row.previous)]
              : []),
          ].join(", ")}
          tabIndex={0}
          className="relative h-36 [touch-action:pan-y] cursor-crosshair rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card @max-[22rem]/plot:h-32"
          onPointerUp={touch.up}
          onPointerDown={(e) => {
            if (e.pointerType === "touch") {
              point(undefined);
              return touch.down(e);
            }
            const i = nearest(e);
            select(rows[i].id);
            point(i);
          }}
          onPointerMove={(e) => {
            if (e.pointerType === "touch") return touch.move(e);
            const i = nearest(e);
            point(i);
            if (e.buttons === 1) select(rows[i].id);
          }}
          onPointerLeave={() => point(undefined)}
          onPointerCancel={(e) => {
            touch.cancel(e);
            point(undefined);
          }}
          onKeyDown={(e) => {
            const index = (
              {
                ArrowLeft: active - 1,
                ArrowDown: active - 1,
                ArrowRight: active + 1,
                ArrowUp: active + 1,
                Home: 0,
                End: count - 1,
              } as Record<string, number>
            )[e.key];
            if (index === undefined) return;
            e.preventDefault();
            point(undefined);
            select(rows[Math.min(count - 1, Math.max(0, index))].id);
          }}
        >
          {ticks.map((t) => (
            <span
              key={String(t)}
              className={
                "absolute inset-x-0 border-t border-border " +
                (t === 0n ? "" : "border-dashed")
              }
              style={{ top: top(t) }}
            />
          ))}
          <svg
            className="absolute inset-0 h-full w-full overflow-visible"
            viewBox={"0 0 " + width + " " + height}
            preserveAspectRatio="none"
            aria-hidden
          >
            {changed && (
              <LineSeries
                xScale={xScale}
                yScale={yScale}
                data={rows.map((r, i) => ({
                  day: time(i),
                  value: level(r.previous ?? r.value) - zero,
                }))}
                color="var(--muted-foreground)"
              />
            )}
            {kind === "area" ? (
              <AreaSeries
                chartId={id}
                xScale={xScale}
                yScale={yScale}
                data={points}
                chartWidth={width}
                chartHeight={height}
                threshold={reserve === undefined ? 0 : level(reserve) - zero}
                color="var(--info)"
              />
            ) : scatter ? null : (
              <g className="[&_path]:[stroke-dasharray:none] [&_path]:[stroke-width:2]">
                <LineSeries
                  data={points}
                  xScale={xScale}
                  yScale={yScale}
                  color="var(--info)"
                />
              </g>
            )}
            {reserve !== undefined && (
              <ReserveLine width={width} y={yScale(level(reserve) - zero)} />
            )}
          </svg>
          {scatter && (
            <>
              {rows.map((r, i) => (
                <span
                  key={r.id}
                  aria-hidden
                  className="absolute size-2 -translate-1/2 rounded-full border border-info bg-info/60"
                  style={{
                    left: (xScale(time(i)) * 100) / width + "%",
                    top: top(r.value),
                  }}
                />
              ))}
              <span
                className="absolute inset-x-0 border-t border-dashed border-muted-foreground/60"
                style={{ top: top(row.value) }}
              />
            </>
          )}
          <span
            aria-hidden
            className="absolute inset-y-0 border-l border-dashed border-foreground/40"
            style={{ left }}
          />
          {changed &&
            row.previous !== undefined &&
            row.previous !== row.value && (
              <span
                className="absolute size-2 -translate-1/2 rounded-full border border-muted-foreground bg-card"
                style={{ left, top: top(row.previous) }}
              />
            )}
          <span
            className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-card bg-info ring-1 ring-info"
            style={{ left, top: top(row.value) }}
          />
        </div>
        <div
          aria-hidden
          className="col-start-2 flex justify-between gap-2 text-[11px] text-muted-foreground"
        >
          <span className="truncate">
            {scatter ? rows[0].date : rows[0].label}
          </span>
          {end > start && (
            <span className="truncate">
              {scatter ? rows[count - 1].date : rows[count - 1].label}
            </span>
          )}
        </div>
      </div>
      {reserve !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-muted-foreground">
          <span>End of day</span>
          <span className="inline-flex max-w-full items-center gap-1.5 wrap-anywhere">
            <span
              aria-hidden
              className="w-4 shrink-0 border-t-2 border-dashed"
              style={{ borderColor: seriesColors.Reserve }}
            />
            Reserve {amount(row, reserve)}
          </span>
        </div>
      )}
    </div>
  );
}
