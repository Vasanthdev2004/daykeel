/* Adapted from Thesys dashboard comparison/{Bars,Dumbbell}, tables/Table
 * @ ddaec48 and apps/web/src/components/ui/{table,button} @ 0cf50e1.
 * MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Input } from "@/shell/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/shell/components/ui/table";
import type { Datum } from "@/lib/dashboard-data";
import { amount, extent, ScenarioKey, type Series } from "./shared";

function Label({ row, onDay }: { row: Datum; onDay?: Series["onDay"] }) {
  const day = row.day;
  if (day === undefined || !onDay)
    return <span className="min-w-0 wrap-anywhere">{row.label}</span>;
  return (
    <Button
      variant="link"
      size="xs-multiline"
      className="min-w-0 shrink justify-start gap-1 px-0 text-left text-xs font-normal text-foreground"
      onClick={() => onDay(day)}
    >
      <span className="min-w-0 wrap-anywhere">{row.label}</span>
      <ArrowUpRight aria-hidden className="size-3 shrink-0 text-icon-muted" />
    </Button>
  );
}

export function DataTable({ rows, onDay, mixed }: Series & { mixed: boolean }) {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"ascending" | "descending" | undefined>();
  const term = query.trim().toLowerCase();
  const search = rows.length > 8;
  const prior = rows.some(
    (r) => r.previous !== undefined && r.previous !== r.value,
  );
  const visible = rows.filter(
    (r) =>
      !search ||
      !term ||
      [
        r.label,
        r.detail,
        r.date,
        r.currency,
        amount(r),
        ...(r.previous !== undefined ? [amount(r, r.previous)] : []),
      ].some((v) => v?.toLowerCase().includes(term)),
  );
  if (order && !mixed)
    visible.sort((a, b) =>
      a.value === b.value
        ? 0
        : (a.value > b.value ? 1 : -1) * (order === "ascending" ? 1 : -1),
    );
  const Sort =
    order === "ascending"
      ? ArrowUp
      : order === "descending"
        ? ArrowDown
        : ArrowUpDown;
  return (
    <div className="min-w-0 space-y-2">
      {search && (
        <Input
          type="search"
          size="compact"
          aria-label="Search rows"
          placeholder="Search rows"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div
        className="max-h-72 overflow-y-auto rounded-md focus-visible:outline-ring"
        tabIndex={rows.length > 4 ? 0 : undefined}
      >
        <Table className="table-fixed" aria-label="Financial details">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="h-8 px-0 text-muted-foreground">
                Item
              </TableHead>
              <TableHead
                scope="col"
                className="h-8 w-[46%] px-0 text-right"
                aria-sort={mixed ? undefined : (order ?? "none")}
              >
                {mixed ? (
                  "Amount"
                ) : (
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    className="px-0 text-xs"
                    onClick={() =>
                      setOrder(
                        order === "descending"
                          ? "ascending"
                          : order === "ascending"
                            ? undefined
                            : "descending",
                      )
                    }
                  >
                    {prior ? "Scenario" : "Amount"}
                    <Sort aria-hidden className="size-3" />
                  </Button>
                )}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="ps-0 pe-2 whitespace-normal wrap-anywhere">
                  <Label row={r} onDay={onDay} />
                  {(r.date || r.detail) && (
                    <span className="block text-muted-foreground">
                      {[r.date, r.detail].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-0 text-right whitespace-normal wrap-anywhere">
                  <span className="font-medium">{amount(r)}</span>
                  {prior && r.previous !== undefined && (
                    <span className="block text-muted-foreground">
                      Original {amount(r, r.previous)}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!visible.length && (
              <TableRow>
                <TableCell colSpan={2} className="text-muted-foreground">
                  No matching rows
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function RowChart({
  rows,
  onDay,
  compare = false,
}: Series & { compare?: boolean }) {
  const paired = compare && rows.every((r) => r.previous !== undefined);
  const before =
    paired ||
    rows.some((r) => r.previous !== undefined && r.previous !== r.value);
  const { x, low, high } = extent(
    rows.flatMap((r) => [r.value, r.previous ?? r.value]),
  );
  const zero = x(0n) * 100;
  return (
    <>
      {before && <ScenarioKey bars={!paired} />}
      <div
        className="max-h-72 overflow-y-auto rounded-md px-1 focus-visible:outline-ring"
        tabIndex={rows.length > 5 ? 0 : undefined}
      >
        {rows.map((row) => {
          const prev = row.previous;
          const a = x(paired && prev !== undefined ? prev : 0n) * 100;
          const b = x(row.value) * 100;
          return (
            <div
              key={row.id}
              className="group/row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 py-1.5 @min-[26rem]/plot:grid-cols-[minmax(0,1fr)_1.5fr_minmax(0,1fr)]"
            >
              <Label row={row} onDay={onDay} />
              <div
                className="col-span-full row-start-2 mx-1.5 relative flex h-4 items-center @min-[26rem]/plot:col-span-1 @min-[26rem]/plot:row-start-auto"
                aria-hidden
              >
                <span className="absolute inset-x-0 h-px bg-border" />
                {low < 0n && high > 0n && (
                  <span
                    className="absolute h-full w-px bg-muted-foreground/65"
                    style={{ left: zero + "%" }}
                  />
                )}
                <span
                  className={
                    "absolute rounded-sm group-hover/row:opacity-100 " +
                    (paired
                      ? "h-1.5 bg-info/55"
                      : row.value < 0n
                        ? "h-2.5 bg-(--gold)"
                        : "h-2.5 bg-info")
                  }
                  style={{
                    left: Math.min(a, b) + "%",
                    width: Math.abs(a - b) + "%",
                  }}
                />
                {paired ? (
                  <>
                    <span
                      className="absolute size-2.5 -translate-x-1/2 rounded-full bg-card ring-1 ring-inset ring-foreground"
                      style={{ left: a + "%" }}
                    />
                    <span
                      className="absolute size-2.5 -translate-x-1/2 rounded-full bg-foreground"
                      style={{ left: b + "%" }}
                    />
                  </>
                ) : (
                  before &&
                  prev !== undefined && (
                    <span
                      className="absolute h-4 border-l border-dashed border-foreground"
                      style={{ left: x(prev) * 100 + "%" }}
                    />
                  )
                )}
              </div>
              <span className="min-w-0 max-w-[10rem] text-right font-medium wrap-anywhere @min-[26rem]/plot:max-w-none">
                {before && prev !== undefined && (
                  <span className="font-normal text-muted-foreground">
                    <span className="sr-only">Original </span>
                    {amount(row, prev)} →{" "}
                  </span>
                )}
                {amount(row)}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
