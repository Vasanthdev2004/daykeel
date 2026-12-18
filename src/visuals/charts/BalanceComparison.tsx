/* Adapted from Thesys packages/libraries/dashboard/src/components/comparison/
 * Dumbbell/Dumbbell.tsx and shared/DeltaBadge @ ddaec48. MIT, see LICENSE.visuals. */
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { formatAmount } from "@/lib/currencies";

type AmountPair = { previous: bigint; current: bigint; currency: string };

export function DeltaBadge({
  previous,
  current,
  currency,
  breach = false,
}: AmountPair & { breach?: boolean }) {
  const delta = current - previous;
  if (delta === 0n) return null;
  const Direction = delta > 0n ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      data-slot="delta-badge"
      className={
        "inline-flex items-center gap-0.5 text-xs font-medium whitespace-nowrap tabular-nums " +
        (breach ? "bad" : delta > 0n ? "good" : "text-muted-foreground")
      }
    >
      <Direction aria-hidden className="size-3.5" />
      <span className="sr-only">Change </span>
      {delta > 0n && "+"}
      {formatAmount(delta, currency)}
    </span>
  );
}

// Before is an open ring and after a filled dot. Both balances share the
// same scale. Only the position of a mark is converted to a JS number.
export function BalanceComparison({
  before,
  after,
  currency,
  reserve,
  beforeLabel = "Original",
  afterLabel = "Scenario",
}: {
  before: { final: bigint; lowest: { balance: bigint } };
  after: { final: bigint; lowest: { balance: bigint } };
  currency: string;
  reserve: bigint;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const rows = [
    { label: "Closing balance", previous: before.final, current: after.final },
    {
      label: "Lowest balance",
      previous: before.lowest.balance,
      current: after.lowest.balance,
    },
  ];
  const all = rows.flatMap((row) => [row.previous, row.current]);
  const min = all.reduce((a, b) => (a < b ? a : b), 0n);
  const max = all.reduce((a, b) => (a > b ? a : b), 0n);
  const x = (value: bigint) =>
    max === min ? 50 : Number(((value - min) * 10000n) / (max - min)) / 100;
  const money = (value: bigint) => formatAmount(value, currency);
  return (
    <div
      data-slot="balance-comparison"
      className="@container/comparison space-y-2.5 text-xs tabular-nums"
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full ring-1 ring-inset ring-foreground" />
          {beforeLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-foreground" />
          {afterLabel}
        </span>
      </div>
      {rows.map(({ label, previous, current }) => {
        const a = x(previous),
          b = x(current);
        return (
          <div
            key={label}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 @min-[30rem]/comparison:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1.15fr)]"
          >
            <span className="col-span-full text-muted-foreground @min-[30rem]/comparison:col-span-1">
              {label}
            </span>
            <div
              className="relative mx-1.5 h-4 min-w-8 @max-[30rem]/comparison:col-span-3 @max-[30rem]/comparison:row-start-3"
              aria-hidden
            >
              <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
              {min < 0n && max > 0n && (
                <div
                  className="absolute inset-y-0 border-l border-dashed border-muted-foreground/70"
                  style={{ left: x(0n) + "%" }}
                />
              )}
              <span
                className={
                  "absolute top-1 h-2 rounded-full " +
                  (current < reserve
                    ? "bg-destructive/40"
                    : current > previous
                      ? "bg-success/45"
                      : "bg-info/40")
                }
                style={{
                  left: Math.min(a, b) + "%",
                  width: Math.abs(b - a) + "%",
                }}
              />
              <span
                className="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-card ring-[1.5px] ring-inset ring-foreground"
                style={{ left: a + "%" }}
              />
              <span
                className="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-foreground ring-2 ring-card"
                style={{ left: b + "%" }}
              />
            </div>
            <div className="col-span-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 @min-[30rem]/comparison:col-span-1 @min-[30rem]/comparison:justify-end">
              <span className="flex flex-wrap items-baseline gap-x-1.5 wrap-anywhere">
                <span className="sr-only">{beforeLabel}</span>
                <span className="text-muted-foreground">{money(previous)}</span>
                <span aria-hidden className="text-muted-foreground">
                  →
                </span>
                <span className="sr-only">{afterLabel}</span>
                <span
                  className={
                    "text-sm font-medium " +
                    (current < reserve ? "bad" : "text-foreground")
                  }
                >
                  {money(current)}
                </span>
              </span>
              <DeltaBadge
                previous={previous}
                current={current}
                currency={currency}
                breach={current < reserve}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
