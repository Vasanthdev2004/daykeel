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
    <div className="decision-chart-legend flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground @max-[440px]:gap-x-2">
      {items.map((item) => {
        const isHidden = hiddenSeries.has(item.key);
        const dash =
          item.key === "Original"
            ? "5 4"
            : item.key === "Reserve"
              ? "4 4"
              : undefined;
        const content = (
          <>
            <svg
              aria-hidden
              width="16"
              height="8"
              className="shrink-0"
              opacity={isHidden ? 0.4 : 1}
            >
              <path
                d="M0 4H16"
                stroke={item.color}
                strokeWidth={dash ? 1.5 : 2}
                strokeDasharray={dash}
              />
            </svg>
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
            className="decision-chart-legend-item min-h-6 gap-1.5 rounded-sm font-normal aria-[pressed=false]:line-through"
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
