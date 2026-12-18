/* Adapted from apps/web/src/components/usage/UsageShareBar.tsx
 * @ 0cf50e1. Copyright (c) 2026 T3 Tools Inc. MIT, see LICENSE.shell.
 * Keep exact minor units in the legend and omit the bar when values are missing. */
import type { ReactNode } from "react";

const colors = [
  "var(--gold)",
  "var(--mint)",
  "#7294da",
  "#b088ce",
  "#d28085",
  "#609eaa",
  "var(--soft)",
];

export function UsageShareBar({
  label,
  segments,
  format,
  aside,
}: {
  label: string;
  segments: { label: string; total: bigint | null }[];
  format: (value: bigint | null) => string;
  aside?: ReactNode;
}) {
  const total = segments.reduce(
    (sum, segment) => sum + (segment.total ?? 0n),
    0n,
  );
  const complete =
    total > 0n && segments.every((segment) => segment.total !== null);
  const legend = segments.map((segment, i) => ({
    ...segment,
    color: colors[i % colors.length],
    share: complete ? (Number(segment.total) / Number(total)) * 100 : 0,
  }));

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium text-foreground">{label}</h3>
        {aside}
      </div>
      {complete && (
        <div aria-hidden className="flex h-2 overflow-hidden rounded-full">
          {legend.map((segment) => (
            <div
              key={segment.label}
              className="h-full"
              style={{
                flex: segment.share + " 1 0",
                backgroundColor: segment.color,
              }}
              title={
                segment.label +
                " · " +
                format(segment.total) +
                " · " +
                segment.share.toFixed(1) +
                "%"
              }
            />
          ))}
        </div>
      )}
      <ul
        aria-label={label}
        className="flex max-h-48 flex-wrap gap-x-4 gap-y-1 overflow-auto text-xs"
      >
        {legend.map((segment) => (
          <li
            key={segment.label}
            className="flex min-w-0 flex-wrap items-center gap-1.5 wrap-anywhere"
          >
            {complete && (
              <span
                aria-hidden
                className="size-2 rounded-xs"
                style={{ backgroundColor: segment.color }}
              />
            )}
            <span className="text-muted-foreground">{segment.label}</span>
            <span className="text-foreground tabular-nums">
              {format(segment.total)}
            </span>
            {complete && (
              <span className="sr-only">{segment.share.toFixed(1)}%</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
