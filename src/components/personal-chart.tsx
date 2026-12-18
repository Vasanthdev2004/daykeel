/* Adapted from apps/web/src/components/usage/UsagePage.tsx
 * @ 0cf50e1 and Thesys dashboard/shared/ViewSwitch, React UI
 * Charts/shared/core/DefaultLegend @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { useState } from "react";
import { ArrowUpRight, ChartSpline, List, Table2 } from "lucide-react";
import { formatAmount } from "@/lib/currencies";
import { blocks } from "@/lib/layout-language";
import { dateLabel, isoDay } from "@/lib/transactions";
import { DefaultLegend } from "@/visuals/charts/DefaultLegend";
import { useSeriesVisibility } from "@/visuals/charts/useSeriesVisibility";
import { ViewSwitch } from "@/visuals/charts/ViewSwitch";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import {
  UsageProviderChart,
  seriesColors,
} from "@/shell/components/usage/UsageProviderChart";
import { useWork } from "./context";

function calendarRange(start: number, end: number) {
  const span = end - start;
  const intervals = span < 2 ? span : span < 8 ? 2 : 4;
  const years = isoDay(start).slice(0, 4) !== isoDay(end).slice(0, 4);
  const ticks = intervals
    ? Array.from(
        { length: intervals + 1 },
        (_, i) => start + Math.round((span * i) / intervals),
      )
    : [start];
  return {
    start,
    end,
    ticks,
    label: (day: number, long = false) => dateLabel(day, long || years),
  };
}

export function PersonalChart() {
  const { l, t, f, baseline, show, compare, manage } = useWork();
  const [view, setView] = useState<"chart" | "table">("chart");
  const original = baseline.blocked ? null : baseline.series;
  const changed =
    !!original &&
    !f.blocked &&
    (f.series.length !== original.length ||
      f.series.some(
        (row, index) =>
          row.day !== original[index].day ||
          row.balance !== original[index].balance,
      ));
  const { hiddenSeries, toggleSeries } = useSeriesVisibility(
    changed ? ["Projected", "Original", "Reserve"] : ["Projected", "Reserve"],
  );
  if (f.blocked || (!l.transactions.length && f.series.length <= 1))
    return null;
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  // Hiding a comparison line must not change the date range or closing date.
  const start = Math.min(f.series[0].day, original?.[0].day ?? Infinity);
  const end = Math.max(
    f.series.at(-1)!.day,
    original?.at(-1)?.day ?? -Infinity,
  );
  const calendar = calendarRange(start, end);
  const sparse = end - start >= 90;
  const table = view === "table";
  const low = f.breach ?? f.lowest;
  return (
    <Card
      title="Cash timeline"
      badge={t.code.includes(blocks.counter) ? "Current plan" : undefined}
      className="timeline min-w-0 pb-3 sm:pb-3 @max-[420px]:[&>[data-slot=card-header]]:gap-1 @max-[420px]:[&>[data-slot=card-header]>div]:gap-1"
      actions={
        <>
          {changed && (
            <Button
              size="compact"
              aria-label="Review changes"
              variant="ghost-muted"
              onClick={compare}
            >
              <span className="@max-[460px]:hidden">Review changes</span>{" "}
              <ArrowUpRight />
            </Button>
          )}
          <ViewSwitch
            label="Timeline view"
            value={view}
            onChange={setView}
            options={[
              { value: "chart", label: "Chart", icon: <ChartSpline /> },
              {
                value: "table",
                label: sparse ? "Posting balances" : "Daily balances",
                icon: <Table2 />,
              },
            ]}
          />
          <Button
            variant="outline"
            size="icon-xs"
            aria-label="Manage transactions"
            title="Manage transactions"
            onClick={() => manage("list")}
          >
            <List />
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 [&_.decision-chart-legend]:min-w-0 [&_.decision-chart-legend-item]:max-w-full [&_.decision-chart-legend-item]:wrap-anywhere [--inline-button-white-space:normal]">
        <InlineButton
          className="final max-w-full flex-col items-start gap-0.5 text-left"
          onClick={() => show(end)}
        >
          <span className="wrap-anywhere text-2xl font-semibold leading-tight tabular-nums">
            {money(f.final)}
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {dateLabel(end, true)} balance
          </span>
        </InlineButton>
        {!table && (
          <DefaultLegend
            items={[
              {
                key: "Projected",
                label: "Projected",
                color: seriesColors.Projected,
                fixed: true,
              },
              ...(changed && !baseline.blocked
                ? [
                    {
                      key: "Original",
                      label: "Original " + money(baseline.final),
                      color: seriesColors.Original,
                    },
                  ]
                : []),
              {
                key: "Reserve",
                label: money(l.reserve) + " reserve",
                color: seriesColors.Reserve,
              },
            ]}
            hiddenSeries={hiddenSeries}
            onItemClick={toggleSeries}
          />
        )}
      </div>
      <UsageProviderChart
        accountCurrency={l.accountCurrency}
        projected={f.series}
        original={
          original && changed && (table || !hiddenSeries.has("Original"))
            ? original
            : undefined
        }
        calendar={calendar}
        table={table}
        hideReserve={hiddenSeries.has("Reserve")}
        reserve={l.reserve}
        show={show}
      >
        {({ left, top }) =>
          f.series.map((row, i, all) => {
            // Keep short schedules legible, and avoid a mass of overlapping
            // controls for large imports. The chart is one keyboard stop.
            if (
              row !== low &&
              i !== 0 &&
              i !== all.length - 1 &&
              (all.length > 24 || all[i + 1].day === row.day)
            )
              return null;
            return (
              <span
                key={row.id}
                aria-hidden
                className="pointer-events-none absolute size-2 -translate-1/2 rounded-full border-2 border-current bg-card"
                style={{
                  left: left(row.day),
                  top: top(row.balance),
                  color:
                    row.balance < l.reserve
                      ? "var(--red)"
                      : seriesColors.Projected,
                }}
              />
            );
          })
        }
      </UsageProviderChart>
      {table && (
        <p className="mt-2 text-xs text-muted-foreground">
          {sparse
            ? "Closing balances on posting dates only."
            : "Closing balances by day."}{" "}
          Select a date to see each payment in order.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">
        <InlineButton
          onClick={() => show(low.day)}
          className="max-w-full flex-wrap justify-start gap-x-2 [--inline-button-white-space:normal]"
        >
          <span>
            {f.breach ? "First shortfall" : "Lowest balance"} ·{" "}
            {dateLabel(low.day, true)}
          </span>
          <span
            className={
              f.breach
                ? "wrap-anywhere text-destructive-foreground tabular-nums"
                : "wrap-anywhere tabular-nums"
            }
          >
            {money(low.balance)}
          </span>
          <ArrowUpRight className="size-3.5" />
        </InlineButton>
        {low !== f.lowest && (
          <InlineButton
            tone="muted"
            onClick={() => show(f.lowest.day)}
            className="max-w-full wrap-anywhere [--inline-button-white-space:normal]"
          >
            Lowest · {dateLabel(f.lowest.day, true)} · {money(f.lowest.balance)}
          </InlineButton>
        )}
      </div>
    </Card>
  );
}
