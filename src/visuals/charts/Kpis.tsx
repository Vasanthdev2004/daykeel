/* Adapted from Thesys packages/libraries/dashboard/src/components/metrics/
 * Kpis/{Kpis,CompactKpi}.tsx @ ddaec48 and apps/web/src/components/usage/
 * UsagePage.tsx (Metric) @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
import type { ReactNode } from "react";
import { cn } from "@/shell/lib/utils";

type Fact = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "good" | "bad";
};

// The short strips here have at most four facts. Container queries balance
// the rows in narrow panels without a second layout pass or a width observer.
export function Kpis({
  items,
  className,
}: {
  items: readonly Fact[];
  className?: string;
}) {
  const three = items.length === 3;
  return (
    <div className="@container/kpis min-w-0">
      <dl
        aria-live="polite"
        className={cn(
          "grid gap-y-3",
          className,
          three
            ? "grid-cols-3 @max-[275px]/kpis:grid-cols-2 @max-[275px]/kpis:[&>:first-child]:col-span-full"
            : items.length === 1
              ? "grid-cols-1"
              : "grid-cols-2",
          items.length === 4 && "@min-[30rem]/kpis:grid-cols-4",
        )}
      >
        {items.map(({ label, value, hint, tone }, index) => {
          const divided = three ? index > 0 : index % 2 === 1;
          return (
            <div
              key={label}
              className={cn(
                "min-w-0 space-y-0.5 border-dotted border-border text-xs wrap-anywhere not-last:pe-2",
                divided && "border-s ps-2 @min-[26rem]/kpis:ps-4",
                three &&
                  index === 1 &&
                  "@max-[275px]/kpis:border-0 @max-[275px]/kpis:ps-0",
                items.length === 4 &&
                  index === 2 &&
                  "@min-[30rem]/kpis:border-s @min-[30rem]/kpis:ps-4",
              )}
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd
                className={cn(
                  "text-[15px] leading-6 font-medium tabular-nums @min-[26rem]/kpis:text-base",
                  tone ?? "text-foreground",
                )}
              >
                {value}
              </dd>
              {hint != null && (
                <dd className="text-muted-foreground tabular-nums">{hint}</dd>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}
