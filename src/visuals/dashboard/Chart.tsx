/* Adapted from Thesys dashboard shared/States and charts @ ddaec48.
 * MIT, see LICENSE.visuals. */
"use client";
import type { Datum } from "@/lib/dashboard-data";
import type { ChartStyle } from "@/lib/dashboard-catalog";
import { Trend } from "./Trend";
import { Heatmap } from "./Heatmap";
import { Composition } from "./Composition";
import { DataTable, RowChart } from "./Rows";
import { Waterfall } from "./Waterfall";
import { Funnel } from "./Funnel";
import type { Series } from "./shared";

export type ChartKind = ChartStyle;

function plot(
  kind: ChartKind,
  rows: Datum[],
  onDay: Series["onDay"],
  reserve?: bigint,
) {
  const props = { rows, onDay };
  const mixed = rows.some((row) => row.currency !== rows[0].currency);
  if (kind === "table" || mixed) return <DataTable {...props} mixed={mixed} />;
  switch (kind) {
    case "area":
    case "line":
    case "scatter":
      return <Trend {...props} kind={kind} reserve={reserve} />;
    case "funnel":
      if (
        rows.length < 2 ||
        rows.some(
          (r, i) => r.value < 0n || (i > 0 && r.value > rows[i - 1].value),
        ) ||
        !rows[0].value
      )
        return <DataTable {...props} mixed={false} />;
      return <Funnel {...props} />;
    case "bar":
    case "comparison":
      return <RowChart {...props} compare={kind === "comparison"} />;
    case "waterfall":
      return rows.every((r) => r.kind) ? (
        <Waterfall {...props} />
      ) : (
        <RowChart {...props} />
      );
    case "heatmap":
      return rows.every((r) => r.date && r.value >= 0n) ? (
        <Heatmap {...props} />
      ) : (
        <RowChart {...props} />
      );
    default:
      if (kind === "radar" && rows.filter((r) => r.value > 0n).length < 3)
        return (
          <>
            <div className="mb-2 text-muted-foreground">
              Radar needs at least three spending groups. Showing amounts.
            </div>
            <RowChart {...props} />
          </>
        );
      // A share has no interpretation for a signed or zero-sum series.
      if (rows.some((r) => r.value < 0n) || !rows.some((r) => r.value > 0n))
        return (
          <>
            <div className="mb-2 text-muted-foreground">
              Shares require positive values. Showing amounts.
            </div>
            <RowChart {...props} />
          </>
        );
      return <Composition {...props} kind={kind} />;
  }
}

export function Chart({
  kind,
  rows,
  onDay,
  reserve,
}: Series & { kind: ChartKind; reserve?: bigint }) {
  if (!rows.length) return null;
  return (
    <div
      data-chart={kind}
      className="@container/plot min-w-0 text-xs tabular-nums"
    >
      {plot(kind, rows, onDay, reserve)}
    </div>
  );
}
