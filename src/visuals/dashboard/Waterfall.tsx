/* Adapted from Thesys packages/libraries/dashboard/src/components/
 * composition/Waterfall/Waterfall.tsx @ ddaec48. MIT, see LICENSE.visuals. */
"use client";
import { useId } from "react";
import { amount, extent, TextureTile, type Series } from "./shared";

const marks = [
  { label: "Total", color: "var(--info)" },
  { label: "Increase", color: "var(--mint)" },
  { label: "Decrease", color: "var(--gold)" },
];

function rangeBars(rows: Series["rows"]) {
  let running = 0n;
  return rows.map((r) => {
    const total = r.kind === "total";
    const from = total ? 0n : running;
    // A total is an absolute level. A delta is a signed change from the
    // previous level, including when the range crosses the zero line.
    const to = total ? r.value : running + r.value;
    running = to;
    const mark = total ? 0 : r.value >= 0n ? 1 : 2;
    const text = (mark === 1 && r.value > 0n ? "+" : "") + amount(r);
    return { row: r, from, to, mark, text };
  });
}

export function Waterfall({ rows }: Series) {
  const id = useId();
  const bars = rangeBars(rows);
  const list = bars.some(({ text }) => text.length > (bars.length > 4 ? 7 : 9));
  const { x } = extent(bars.flatMap((r) => [r.from, r.to]));
  const y = (v: bigint) => (1 - x(v)) * 100;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
        {marks.map(
          (m, i) =>
            bars.some((b) => b.mark === i) && (
              <span className="flex items-center gap-1.5" key={m.label}>
                <span
                  aria-hidden
                  className="size-2 rounded-xs"
                  style={{ background: m.color }}
                />
                {m.label}
              </span>
            ),
        )}
      </div>
      <div
        className="relative grid"
        style={{
          gridTemplateColumns: "repeat(" + bars.length + ",minmax(0,1fr))",
        }}
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-32 border-y border-dashed border-border"
        >
          <span
            className="absolute inset-x-0 border-t border-muted-foreground/40"
            style={{ top: y(0n) + "%" }}
          />
        </span>
        {bars.map(({ row, from, to, mark, text }, i) => {
          const color = marks[mark].color;
          const pid = id + "-bar-" + i;
          return (
            <div
              key={row.id}
              className="group/walk grid min-w-0 grid-rows-[8rem_auto] gap-2 px-0.5 text-center"
            >
              <div aria-hidden className="relative flex justify-center">
                {i < bars.length - 1 && (
                  <span
                    className="absolute left-1/2 w-[calc(100%+4px)] border-t border-dotted border-muted-foreground"
                    style={{ top: y(to) + "%" }}
                  />
                )}
                <div
                  className="absolute min-h-0.5 w-[42%] max-w-7 overflow-hidden rounded-[3px] bg-card group-hover/walk:ring-2 group-hover/walk:ring-ring/25"
                  style={{
                    top: Math.min(y(from), y(to)) + "%",
                    height: Math.abs(y(from) - y(to)) + "%",
                  }}
                >
                  <svg className="h-full w-full">
                    <defs>
                      <TextureTile id={pid} ink={color} index={mark} />
                    </defs>
                    <rect
                      width="100%"
                      height="100%"
                      fill={color}
                      opacity=".48"
                    />
                    <rect
                      width="100%"
                      height="100%"
                      fill={"url(#" + pid + ")"}
                    />
                  </svg>
                </div>
              </div>
              {list ? (
                <span aria-hidden className="text-muted-foreground">
                  {i + 1}
                </span>
              ) : (
                <div className="text-[11px] leading-4 wrap-anywhere @min-[24rem]/plot:text-xs">
                  <div className="font-medium">{text}</div>
                  <span className="text-muted-foreground">{row.label}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {list && (
        <ol className="space-y-1.5">
          {bars.map(({ row, text }, i) => (
            <li
              key={row.id}
              className="flex flex-wrap justify-between gap-x-2 wrap-anywhere"
            >
              <span className="text-muted-foreground">
                {i + 1} · {row.label}
              </span>
              <span className="ml-auto font-medium">{text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
