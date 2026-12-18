/* Adapted from apps/web/src/components/usage/UsageProviderChart.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. Thesys series replace the smooth usage curves. */
"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { scaleLinear } from "d3-scale";
import { AreaSeries, LineSeries } from "@/visuals/charts/AreaSeries";
import { Grid } from "@/visuals/charts/Grid";
import { balanceOn, type Posting } from "@/lib/forecast";
import { formatAmount, minorDigits } from "@/lib/currencies";
import {
  Table,
  TableBody,
  TableHead,
  TableRow,
  TableHeader,
  TableCell,
} from "../ui/table";
import { InlineButton } from "../ui/button";
import { dateLabel } from "@/lib/transactions";

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 260;
const TICK_COUNT = 4;
const PLOT_TOP = 8;
const sampleTicks = [1, 6, 11, 16, 21, 26, 31];
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function axisAmount(tick: number, currency: string) {
  const amount = Math.abs(tick) / 10 ** minorDigits(currency);
  // SVG coordinates are approximate. Tooltips and the table always use the
  // original bigint values, including for amounts beyond Number.MAX_SAFE_INTEGER.
  const label =
    amount >= 1e15
      ? amount.toExponential(1)
      : amount >= 1000
        ? compact.format(amount)
        : String(amount);
  return (
    (tick < 0 ? "−" : "") + (currency === "USD" ? "$" : currency + " ") + label
  );
}

type Calendar = {
  start: number;
  end: number;
  ticks: number[];
  label: (day: number, long?: boolean) => string;
};

export const seriesColors = {
  Projected: "var(--info-foreground)",
  Original: "var(--muted-foreground)",
  Reserve: "var(--success-foreground)",
};

type Series = { label: "Projected" | "Original"; rows: Posting[] };
type Position = {
  left: (day: number) => string;
  top: (amount: bigint) => string;
};

function points(rows: Posting[], start: number, end: number) {
  const values = rows.map((row) => ({
    day: row.day,
    value: Number(row.balance),
  }));
  const last = values[values.length - 1];
  if (values[0].day > start) values.unshift({ ...values[0], day: start });
  if (last.day < end) values.push({ ...last, day: end });
  return values;
}

function balanceScale(rows: Posting[][], reserve: bigint) {
  const values = rows.flatMap((series) =>
    series.map((row) => Number(row.balance)),
  );
  return scaleLinear()
    .domain([Math.min(0, ...values), Math.max(1, Number(reserve), ...values)])
    .nice(TICK_COUNT)
    .range([VIEW_HEIGHT, PLOT_TOP]);
}

export function ReserveLine({
  y,
  width = VIEW_WIDTH,
}: {
  y: number;
  width?: number;
}) {
  return (
    <line
      data-series="reserve"
      x1="0"
      x2={width}
      y1={y}
      y2={y}
      stroke={seriesColors.Reserve}
      strokeWidth={1.5}
      strokeDasharray="4 4"
      opacity=".68"
      vectorEffect="non-scaling-stroke"
    />
  );
}

function ReserveLabel({ y }: { y: number }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-0 rounded-sm bg-card/95 px-1 text-2xs font-medium text-success-foreground"
      style={{
        top: (y / VIEW_HEIGHT) * 100 + "%",
        transform:
          y < VIEW_HEIGHT * 0.35
            ? "translateY(3px)"
            : "translateY(calc(-100% - 3px))",
      }}
    >
      Reserve
    </span>
  );
}

// Compact KPI preview adapted from Thesys dashboard/shared/Sparkline @ ddaec48.
// Use the full chart's posting order, scale and area path, including same-day steps.
export function OfferChart({
  rows,
  limitRows,
  original,
  reserve,
  low,
  calendar,
  renewal,
  accountCurrency,
}: {
  accountCurrency: string;
  rows: Posting[];
  limitRows: Posting[];
  original: Posting[];
  reserve: bigint;
  low: Posting;
  calendar: boolean;
  renewal: boolean;
}) {
  const chartId = useId();
  const start = calendar ? Math.min(limitRows[0].day, original[0].day) : 1;
  const end = calendar
    ? Math.max(limitRows.at(-1)!.day, original.at(-1)!.day)
    : 31;
  const [left, right] = start === end ? [start - 0.5, end + 0.5] : [start, end];
  const xScale = scaleLinear().domain([left, right]).range([0, VIEW_WIDTH]);
  // The boundary test uses the limit's domain even if its last cent crossed zero.
  const yScale = balanceScale([limitRows, original], reserve);
  const reserveY = yScale(Number(reserve));
  const purchase = rows.find((row) => row.id === "purchase");
  const added = renewal && rows.find((row) => row.id === "renewal");
  const advance = rows.find((row) => row.id === "advance");
  const date = (row: Posting) =>
    calendar ? dateLabel(row.day) : "Mar " + row.day;
  const fraction = (row: Posting) => xScale(row.day) / VIEW_WIDTH;
  const lowAt = fraction(low);
  const labels: { row: Posting; label: string; alignEnd: boolean }[] = [];
  // Keep adjacent dates legible even when a day is just ten pixels wide.
  // The low always has priority. During review, label the new debit instead.
  if (added && fraction(added) < lowAt && lowAt < 0.58) {
    labels.push({
      row: added,
      label: date(added) + " · " + formatAmount(added.amount, added.currency),
      alignEnd: true,
    });
  } else if (lowAt < 0.58) {
    const beforeLow =
      advance && fraction(advance) < lowAt && fraction(advance) >= 0.16;
    if (
      purchase &&
      fraction(purchase) >= 0.14 &&
      fraction(purchase) < lowAt &&
      (!beforeLow || fraction(advance) - fraction(purchase) >= 0.095)
    ) {
      labels.push({ row: purchase, label: date(purchase), alignEnd: true });
    }
    if (beforeLow)
      labels.push({ row: advance, label: date(advance), alignEnd: true });
  }
  labels.push({
    row: low,
    label: date(low) + " · " + formatAmount(low.balance, accountCurrency),
    alignEnd: lowAt >= 0.58,
  });
  const position = (row: Posting) => ({
    left: fraction(row) * 100 + "%",
    top: (yScale(Number(row.balance)) / VIEW_HEIGHT) * 100 + "%",
  });
  return (
    <div
      aria-hidden
      data-slot="offer-chart"
      className="relative mt-3 mb-2 h-18 @min-[540px]:h-24"
    >
      <svg
        className="h-full w-full overflow-visible"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        preserveAspectRatio="none"
      >
        <AreaSeries
          data={points(rows, left, right)}
          xScale={xScale}
          yScale={yScale}
          color={seriesColors.Projected}
          threshold={Number(reserve)}
          chartWidth={VIEW_WIDTH}
          chartHeight={VIEW_HEIGHT}
          chartId={chartId}
        />
        <ReserveLine y={reserveY} />
      </svg>
      <ReserveLabel y={reserveY} />
      {labels.map(({ row, label, alignEnd }) => (
        <div
          key={row.id}
          className="absolute top-0"
          style={{ left: position(row).left, height: position(row).top }}
        >
          <div
            className={
              "absolute inset-y-0 top-4 border-l border-dashed " +
              (row === added
                ? "border-warning-foreground"
                : "border-muted-foreground/50")
            }
          />
          <span
            data-slot="offer-tick"
            className={
              "absolute top-0 whitespace-nowrap rounded-sm bg-card px-0.5 text-2xs leading-4 tabular-nums " +
              (alignEnd ? "right-0" : "left-0") +
              (labels.length === 3 && row !== purchase
                ? " @max-[530px]:translate-x-3"
                : "") +
              (labels.length === 3 && row === purchase
                ? " @max-[370px]:-translate-x-1.5"
                : "") +
              (row === added
                ? " text-warning-foreground"
                : row === low
                  ? " font-medium text-foreground"
                  : " text-muted-foreground")
            }
          >
            {label}
          </span>
        </div>
      ))}
      {purchase && purchase !== low && (
        <span
          className="absolute size-2 -translate-1/2 rounded-full border-2 border-info-foreground bg-card"
          style={position(purchase)}
        />
      )}
      {advance && advance !== low && (
        <span
          className="absolute size-2 -translate-1/2 rounded-full border-2 border-info-foreground bg-card"
          style={position(advance)}
        />
      )}
      {added && added !== low && (
        <span
          className="absolute size-2 -translate-1/2 rounded-full border-2 border-warning-foreground bg-card"
          style={position(added)}
        />
      )}
      <span
        className={
          "absolute size-2.5 -translate-1/2 rounded-full border-2 border-card " +
          (low.balance < reserve
            ? "bg-destructive-foreground"
            : "bg-success-foreground")
        }
        style={position(low)}
      />
    </div>
  );
}

function UsageChartTooltip({
  tooltipRef,
  accountCurrency,
  day,
  date,
  series,
  reserve,
}: {
  tooltipRef: React.Ref<HTMLDivElement>;
  accountCurrency: string;
  day: number;
  date: string;
  series: Series[];
  reserve: bigint;
}) {
  return (
    <div
      ref={tooltipRef}
      role="tooltip"
      className="surface-glass pointer-events-none absolute z-10 min-w-36 max-w-full rounded-xl border border-border/50 px-2.5 py-2 text-xs shadow-lg"
      style={{
        left: "var(--usage-tooltip-left, 0px)",
        top: "var(--usage-tooltip-top, 0px)",
      }}
    >
      <div className="mb-1 text-muted-foreground">{date}</div>

      {series.map(({ label, rows }) => (
        <div key={label} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: seriesColors[label] }}
            />
            {label}
          </span>
          <span className="wrap-anywhere tabular-nums text-foreground">
            {formatAmount(balanceOn(rows, day), accountCurrency)}
          </span>
        </div>
      ))}
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-border pt-1">
        <span className="text-muted-foreground">Reserve</span>
        <span className="wrap-anywhere tabular-nums text-foreground">
          {formatAmount(reserve, accountCurrency)}
        </span>
      </div>
    </div>
  );
}

export function UsageProviderChart({
  projected,
  original,
  accountCurrency = "USD",
  reserve,
  show,
  table = false,
  hideReserve = false,
  calendar,
  children,
}: {
  projected: Posting[];
  original?: Posting[];
  accountCurrency?: string;
  reserve: bigint;
  show: (day: number) => void;
  table?: boolean;
  hideReserve?: boolean;
  calendar?: Calendar;
  children: (position: Position) => ReactNode;
}) {
  const chartId = useId();
  const series: Series[] = [{ label: "Projected", rows: projected }];
  if (original) series.push({ label: "Original", rows: original });
  const start = calendar?.start ?? 1;
  const end = calendar?.end ?? 31;
  const span = end - start;
  const ticks = calendar?.ticks ?? sampleTicks;
  const label =
    calendar?.label ??
    ((day: number, long = false) => (long ? "March " : "Mar ") + day);
  // A single posting date is still a step with an opening and closing balance.
  const xStart = span === 0 ? start - 0.5 : start;
  const xEnd = span === 0 ? end + 0.5 : end;
  const xScale = scaleLinear().domain([xStart, xEnd]).range([0, VIEW_WIDTH]);
  const postingDatesOnly = span >= 90;
  const days =
    calendar && !table
      ? []
      : postingDatesOnly
        ? [
            ...new Set(series.flatMap((s) => s.rows.map((row) => row.day))),
          ].sort((a, b) => a - b)
        : Array.from({ length: span + 1 }, (_, i) => start + i);
  const yScale = balanceScale(
    series.map((s) => s.rows),
    reserve,
  );
  const top = (amount: bigint) =>
    (yScale(Number(amount)) / VIEW_HEIGHT) * 100 + "%";
  const left = (day: number) => (xScale(day) / VIEW_WIDTH) * 100 + "%";
  const reserveY = yScale(Number(reserve));
  // The pointer's x as a fraction of the plot, so a period change re-derives the hovered bucket.
  const [hoverFraction, setHoverFraction] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverPositionRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredDay =
    hoverFraction === null ? null : start + Math.round(hoverFraction * span);

  const positionTooltip = useCallback(() => {
    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    const hoverPosition = hoverPositionRef.current;
    if (plot === null || tooltip === null || hoverPosition === null) return;

    const gap = 12;
    const tooltipWidth = tooltip.offsetWidth;
    const tooltipHeight = tooltip.offsetHeight;
    const plotWidth = plot.clientWidth;
    const plotHeight = plot.clientHeight;
    const preferredLeft =
      hoverPosition.x + gap + tooltipWidth <= plotWidth
        ? hoverPosition.x + gap
        : hoverPosition.x - gap - tooltipWidth;
    const preferredTop =
      hoverPosition.y + gap + tooltipHeight <= plotHeight
        ? hoverPosition.y + gap
        : hoverPosition.y - gap - tooltipHeight;
    const left = Math.min(
      Math.max(0, preferredLeft),
      Math.max(0, plotWidth - tooltipWidth),
    );
    const top = Math.min(
      Math.max(0, preferredTop),
      Math.max(0, plotHeight - tooltipHeight),
    );
    plot.style.setProperty("--usage-tooltip-left", `${left}px`);
    plot.style.setProperty("--usage-tooltip-top", `${top}px`);
  }, []);

  useLayoutEffect(() => {
    if (hoveredDay === null) return;
    positionTooltip();

    const plot = plotRef.current;
    const tooltip = tooltipRef.current;
    if (plot === null || tooltip === null) return;

    const observer = new ResizeObserver(positionTooltip);
    observer.observe(plot);
    observer.observe(tooltip);
    return () => observer.disconnect();
  }, [hoveredDay, positionTooltip]);

  const handleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const plot = plotRef.current;
    if (plot === null) return;
    if (
      event.pointerType === "touch" ||
      event.buttons ||
      (!calendar &&
        (event.target as Element).closest('[role="slider"],[aria-haspopup="dialog"]'))
    ) {
      setHoverFraction(null);
      return;
    }
    const bounds = plot.getBoundingClientRect();
    if (bounds.width === 0) return;
    const localX = Math.min(
      bounds.width,
      Math.max(0, event.clientX - bounds.left),
    );
    const localY = Math.min(
      bounds.height,
      Math.max(0, event.clientY - bounds.top),
    );
    hoverPositionRef.current = { x: localX, y: localY };
    positionTooltip();
    setHoverFraction(localX / bounds.width);
  };

  function focusDay(day: number) {
    const fraction = span
      ? Math.max(0, Math.min(1, (day - start) / span))
      : 0.5;
    hoverPositionRef.current = {
      x: fraction * (plotRef.current?.clientWidth ?? 0),
      y: 0,
    };
    setHoverFraction(fraction);
  }
  function clearTooltip() {
    hoverPositionRef.current = null;
    setHoverFraction(null);
  }
  const active = hoveredDay ?? start;
  return (
    <div
      className={
        table
          ? "mt-4"
          : calendar
            ? "mt-6 flex flex-col gap-2"
            : "mt-11 flex flex-col gap-2"
      }
      data-slot="usage-chart"
    >
      {!table && (
        <>
          <div className="flex gap-2.5">
            <div
              aria-hidden
              className={
                calendar
                  ? "relative w-20 shrink-0"
                  : "relative w-9 shrink-0 @max-[440px]:w-7"
              }
            >
              {yScale
                .ticks(TICK_COUNT)
                .filter((tick) => !calendar || Number.isInteger(tick))
                .map((tick) => (
                  <span
                    key={tick}
                    className="absolute right-0 -translate-y-1/2 text-2xs text-muted-foreground tabular-nums"
                    style={{ top: (yScale(tick) / VIEW_HEIGHT) * 100 + "%" }}
                  >
                    {calendar
                      ? axisAmount(tick, accountCurrency)
                      : (tick < 0 ? "−$" : "$") +
                        (Math.abs(tick) >= 100000
                          ? Math.abs(tick) / 100000 + "k"
                          : Math.abs(tick) / 100)}
                  </span>
                ))}
            </div>
            <div
              ref={plotRef}
              className="track relative isolate min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-ring"
              onPointerMove={handleMove}
              onPointerLeave={clearTooltip}
              onPointerDown={calendar ? undefined : clearTooltip}
              onFocusCapture={calendar ? undefined : clearTooltip}
              {...(calendar && {
                role: "slider",
                tabIndex: 0,
                "aria-label": "Timeline date",
                "aria-description":
                  "Use the arrow keys to move by day. Press Enter to show the calculation.",
                "aria-valuemin": start,
                "aria-valuemax": end,
                "aria-valuenow": active,
                "aria-valuetext":
                  label(active, true) +
                  ", " +
                  formatAmount(balanceOn(projected, active), accountCurrency),
                onFocus: () => focusDay(active),
                onBlur: clearTooltip,
                onKeyDown: (event: React.KeyboardEvent) => {
                  const next = (
                    {
                      ArrowLeft: active - 1,
                      ArrowDown: active - 1,
                      ArrowRight: active + 1,
                      ArrowUp: active + 1,
                      Home: start,
                      End: end,
                      PageDown: active - 30,
                      PageUp: active + 30,
                    } as Record<string, number>
                  )[event.key];
                  if (typeof next === "number") {
                    event.preventDefault();
                    focusDay(next);
                  } else if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    show(active);
                  }
                },
                onClick: (event: React.MouseEvent<HTMLDivElement>) => {
                  const { left, width } =
                    event.currentTarget.getBoundingClientRect();
                  if (!event.detail || !width) return show(active);
                  const fraction = Math.max(
                    0,
                    Math.min(1, (event.clientX - left) / width),
                  );
                  show(start + Math.round(fraction * span));
                },
              })}
            >
              <svg
                className="h-full w-full overflow-visible"
                viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <Grid
                  yScale={yScale}
                  chartWidth={VIEW_WIDTH}
                  tickCount={TICK_COUNT}
                />
                {!hideReserve && <ReserveLine y={reserveY} />}
                {original && (
                  <LineSeries
                    data={points(original, xStart, xEnd)}
                    xScale={xScale}
                    yScale={yScale}
                    color={seriesColors.Original}
                  />
                )}
                <AreaSeries
                  data={points(projected, xStart, xEnd)}
                  xScale={xScale}
                  yScale={yScale}
                  color={seriesColors.Projected}
                  threshold={Number(reserve)}
                  chartWidth={VIEW_WIDTH}
                  chartHeight={VIEW_HEIGHT}
                  chartId={chartId}
                />
                {hoveredDay && (
                  <line
                    x1={xScale(hoveredDay)}
                    x2={xScale(hoveredDay)}
                    y1={PLOT_TOP}
                    y2={VIEW_HEIGHT}
                    stroke="currentColor"
                    className="text-muted-foreground"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              {!hideReserve && <ReserveLabel y={reserveY} />}
              {children({ left, top })}
              {hoveredDay && (
                <>
                  {series.map(({ rows, label }) => (
                    <span
                      aria-hidden
                      key={label}
                      className="pointer-events-none absolute z-2 size-2.5 -translate-1/2 rounded-full border-2 border-card"
                      style={{
                        left: left(hoveredDay),
                        top: top(balanceOn(rows, hoveredDay)),
                        backgroundColor: seriesColors[label],
                      }}
                    />
                  ))}
                  <UsageChartTooltip
                    tooltipRef={tooltipRef}
                    accountCurrency={accountCurrency}
                    day={hoveredDay}
                    date={label(hoveredDay, true)}
                    series={series}
                    reserve={reserve}
                  />
                </>
              )}
            </div>
          </div>
          <div
            className={`relative h-5 text-2xs text-muted-foreground tabular-nums ${calendar ? "ml-22.5" : "ml-11.5 @max-[440px]:ml-9.5"}`}
          >
            {ticks.map((day, i) => (
              <InlineButton
                key={day}
                tone="muted"
                style={{
                  left: left(day),
                  transform:
                    span > 0 && day === start
                      ? undefined
                      : span > 0 && day === end
                        ? "translateX(-100%)"
                        : "translateX(-50%)",
                }}
                className={`absolute py-0.5 font-normal ${
                  calendar
                    ? day === start || day === end
                      ? ""
                      : i % 2
                        ? "@max-[560px]:hidden"
                        : "@max-[400px]:hidden"
                    : i % 2
                      ? "@max-[480px]:hidden"
                      : ""
                }`}
                onClick={() => show(day)}
              >
                {label(day)}
              </InlineButton>
            ))}
          </div>
        </>
      )}
      {(!calendar || table) && (
        <div
          className={
            table
              ? "[&>[data-slot=table-container]]:max-h-72 [&>[data-slot=table-container]]:overflow-auto rounded-lg border border-border/70"
              : "sr-only [&>[data-slot=table-container]]:overflow-visible"
          }
        >
          <Table className="tabular-nums [&_td]:text-right [&_th:not(:first-child)]:text-right @max-[440px]:[&_td]:px-1 @max-[440px]:[&_th]:px-1">
            <caption className="sr-only">
              {postingDatesOnly ? "Posting date" : "Daily"} cash balances in{" "}
              {accountCurrency}
            </caption>
            <TableHeader className="sticky top-0 z-1 bg-card">
              <TableRow>
                <TableHead scope="col">Day</TableHead>
                {series.map(({ label }) => (
                  <TableHead key={label} scope="col">
                    {label}
                  </TableHead>
                ))}
                <TableHead scope="col">Reserve</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {days.map((day) => (
                <TableRow key={day}>
                  <TableHead scope="row" className="h-8">
                    {table ? (
                      <InlineButton
                        className="underline decoration-border hover:decoration-foreground"
                        onClick={() => show(day)}
                      >
                        {label(day, !!calendar)}
                      </InlineButton>
                    ) : (
                      label(day, true)
                    )}
                  </TableHead>
                  {series.map(({ label, rows }) => {
                    const balance = balanceOn(rows, day);
                    return (
                      <TableCell
                        key={label}
                        className={
                          balance < reserve
                            ? "text-destructive-foreground"
                            : undefined
                        }
                      >
                        {formatAmount(balance, accountCurrency)}
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-muted-foreground">
                    {formatAmount(reserve, accountCurrency)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
