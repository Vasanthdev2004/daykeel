/* Adapted from Thesys, packages/react-ui/src/components/Charts/shared/core/DefaultLegend/DefaultLegend.tsx @ ddaec48. MIT, see LICENSE.visuals. */
"use client";
import { InlineButton } from "@/shell/components/ui/button";

// Three short labels fit without the expanded list. Keep the plan itself
// visible so dragging the invoice always has a visible result.
export function DefaultLegend({
  items,
  hiddenSeries,
  onItemClick,
}: {
  items: { key: string; label: string; color: string; fixed?: boolean }[];
  hiddenSeries: Set<string>;
  onItemClick: (key: string) => void;
}) {
  return (
    <div className="decision-chart-legend flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => {
        const isHidden = hiddenSeries.has(item.key);
        const content = (
          <>
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            {item.label}
          </>
        );
        return item.fixed ? (
          <span
            key={item.key}
            className="decision-chart-legend-item inline-flex items-center gap-1.5"
          >
            {content}
          </span>
        ) : (
          <InlineButton
            key={item.key}
            tone="muted"
            aria-pressed={!isHidden}
            className="decision-chart-legend-item min-h-6 gap-1.5 rounded-sm font-normal aria-[pressed=false]:line-through aria-[pressed=false]:opacity-60"
            title={
              (isHidden ? "Show " : "Hide ") + item.key.toLowerCase() + " line"
            }
            onClick={() => onItemClick(item.key)}
          >
            {content}
          </InlineButton>
        );
      })}
    </div>
  );
}
