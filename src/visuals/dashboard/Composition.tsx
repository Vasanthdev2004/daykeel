/* Adapted from Thesys packages/libraries/dashboard/src/components/
 * composition/{Donut,SegmentedBar,Treemap}, shared/{TextureTile,PartsLegend}
 * and react-ui/src/components/Charts/{PieChart,RadialChart,RadarChart}/parts
 * and Charts/utils/polarUtils.ts @ ddaec48.
 * MIT, see LICENSE.visuals. */
"use client";
import { useId, useState } from "react";
import { arc } from "d3-shape";
import { Button } from "@/shell/components/ui/button";
import type { Datum } from "@/lib/dashboard-data";
import { amount, ratio, TextureTile, type Series } from "./shared";

type Kind = "donut" | "pie" | "radial" | "treemap" | "segmented" | "radar";
const colors = [
  "var(--info)",
  "var(--gold)",
  "var(--mint)",
  "var(--color-violet-400, #a78bfa)",
  "var(--color-rose-400, #fb7185)",
  "var(--color-cyan-500, #06b6d4)",
  "var(--color-orange-500, #f97316)",
  "var(--muted-foreground)",
];
const totalOf = (rows: Datum[]) => rows.reduce((sum, r) => sum + r.value, 0n);

// Bound the legend and ring together. The table view retains each original row.
function foldParts(rows: Datum[]) {
  const positive = rows.filter((r) => r.value > 0n);
  if (positive.length <= 8) return positive;
  const ranked = [...positive].sort((a, b) =>
    a.value > b.value ? -1 : a.value === b.value ? 0 : 1,
  );
  const largest = new Set(ranked.slice(0, 7));
  return [
    ...positive.filter((r) => largest.has(r)),
    {
      id: "folded",
      label: "Other (" + (positive.length - 7) + ")",
      value: totalOf(ranked.slice(7)),
      currency: positive[0].currency,
    },
  ];
}

function shareText(row: Datum, total: bigint) {
  const tenths = (row.value * 1000n + total / 2n) / total;
  if (tenths === 0n) return "<0.1%";
  if (tenths === 1000n && row.value !== total) return ">99.9%";
  return String(Number(tenths) / 10) + "%";
}
function wedge(
  start: number,
  end: number,
  inner: number,
  outer: number,
  pad = 0,
  corner = 0,
) {
  return (
    arc<null>()
      .innerRadius(inner)
      .outerRadius(outer)
      .startAngle(start)
      .endAngle(end)
      .padAngle(pad)
      .cornerRadius(corner)(null) ?? ""
  );
}

type Selection = {
  parts: Datum[];
  total: bigint;
  active: number | null;
  highlight: (index: number | null) => void;
  toggle: (index: number) => void;
};

function Polar({
  parts,
  total,
  active,
  highlight,
  toggle,
  kind,
}: Selection & { kind: "donut" | "pie" | "radial" }) {
  const id = useId();
  const ring = kind === "donut";
  const pie = kind === "pie";
  const focus = active === null ? null : parts[active];
  const value = amount(parts[0], focus?.value ?? total);
  const thickness = 72 / parts.length;
  return (
    <div
      className={
        "relative mx-auto w-full " +
        (ring ? "max-w-[19rem]" : "max-w-[12.5rem]")
      }
    >
      <svg
        aria-hidden
        viewBox={ring ? "0 0 280 144" : "0 0 280 280"}
        className="block w-full"
        onPointerLeave={() => highlight(null)}
      >
        {ring && (
          <defs>
            {parts.map((_, i) => (
              <TextureTile
                key={i}
                id={id + "-pat-" + i}
                index={i}
                ink={colors[i]}
              />
            ))}
            <radialGradient id={id + "-fade"}>
              <stop offset="72%" stopColor="white" stopOpacity="0" />
              <stop offset="100%" stopColor="white" />
            </radialGradient>
            <mask
              id={id + "-mask"}
              x="-126"
              y="-126"
              width="252"
              height="252"
              maskUnits="userSpaceOnUse"
            >
              <circle r="125" fill={"url(#" + id + "-fade)"} />
            </mask>
          </defs>
        )}
        <g transform="translate(140 140)">
          {parts.map((part, i) => {
            const fraction = ratio(part.value, total);
            const a =
              kind === "radial"
                ? 0
                : (ring ? -Math.PI / 2 : 0) +
                  ratio(totalOf(parts.slice(0, i)), total) *
                    (ring ? Math.PI : Math.PI * 2);
            const b = a + fraction * (ring ? Math.PI : Math.PI * 2);
            const pad = parts.length > 1 ? Math.min(0.028, (b - a) * 0.25) : 0;
            const outer = 132 - thickness * i;
            const inner = outer - thickness + Math.min(4, thickness * 0.24);
            return (
              <g
                key={i}
                className="cursor-pointer motion-safe:transition-opacity"
                opacity={active === null || active === i ? 1 : 0.35}
                onPointerEnter={() => highlight(i)}
                onClick={() => toggle(i)}
              >
                {ring ? (
                  <>
                    <path
                      d={wedge(a, b, 95, 125, pad)}
                      fill={colors[i]}
                      opacity=".12"
                    />
                    <path
                      d={wedge(a, b, 95, 125, pad)}
                      fill={"url(#" + id + "-pat-" + i + ")"}
                      mask={"url(#" + id + "-mask)"}
                      opacity=".62"
                    />
                    <path d={wedge(a, b, 127, 133, pad, 3)} fill={colors[i]} />
                  </>
                ) : pie ? (
                  <path d={wedge(a, b, 0, 131, pad, 3)} fill={colors[i]} />
                ) : (
                  <>
                    <path
                      d={wedge(0, Math.PI * 2, inner, outer)}
                      fill={colors[i]}
                      fillOpacity=".14"
                    />
                    <path
                      d={wedge(
                        0,
                        b,
                        inner,
                        outer,
                        0,
                        Math.min(5, thickness / 2),
                      )}
                      fill={colors[i]}
                    />
                  </>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {ring && (
        <div className="pointer-events-none absolute inset-x-[20%] bottom-[2%] grid justify-items-center gap-0.5 text-center">
          <span
            className={
              "max-w-full leading-tight font-semibold tracking-tight wrap-anywhere " +
              (value.length > 11 ? "text-sm" : "text-lg")
            }
          >
            {value}
          </span>
          <span className="max-w-full truncate text-muted-foreground">
            {focus?.label ?? "Total"}
          </span>
        </div>
      )}
      {kind === "radial" && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-base font-medium">
          {focus ? shareText(focus, total) : "100%"}
        </span>
      )}
    </div>
  );
}

type Tile = {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
};
// Binary partition along the longer side avoids strips when several categories
// have a similar weight. Split again inside each child's share of the area.
function tiles(
  parts: Datum[],
  group = parts.map((_, i) => i),
  left = 0,
  top = 0,
  width = 100,
  height = 100,
): Tile[] {
  if (group.length <= 1) return [{ index: group[0], left, top, width, height }];
  const sum = group.reduce((s, i) => s + parts[i].value, 0n);
  let size = 1;
  let weight = parts[group[0]].value;
  while (
    size < group.length - 1 &&
    weight * 2n + parts[group[size]].value < sum
  ) {
    weight += parts[group[size++]].value;
  }
  const f = ratio(weight, sum);
  const vertical = width * 1.65 >= height;
  const dx = vertical ? width * f : 0;
  const dy = vertical ? 0 : height * f;
  return [
    ...tiles(
      parts,
      group.slice(0, size),
      left,
      top,
      vertical ? dx : width,
      vertical ? height : dy,
    ),
    ...tiles(
      parts,
      group.slice(size),
      left + dx,
      top + dy,
      width - dx,
      height - dy,
    ),
  ];
}

function Bands({
  parts,
  total,
  active,
  highlight,
  toggle,
  tree,
}: Selection & { tree: boolean }) {
  const id = useId();
  const layout = tree ? tiles(parts) : null;
  return (
    <div
      aria-hidden
      className={"relative flex w-full " + (tree ? "h-44" : "h-12")}
      onPointerLeave={() => highlight(null)}
    >
      {parts.map((p, i) => {
        const tile = layout?.find((t) => t.index === i);
        const color = colors[i];
        const pid = id + "-part-" + i;
        return (
          <div
            key={i}
            className={
              "cursor-pointer motion-safe:transition-opacity " +
              (tile ? "absolute p-px" : "relative pe-px")
            }
            style={
              tile
                ? {
                    left: tile.left + "%",
                    top: tile.top + "%",
                    width: tile.width + "%",
                    height: tile.height + "%",
                  }
                : { width: 100 * ratio(p.value, total) + "%" }
            }
            onPointerEnter={() => highlight(i)}
            onClick={() => toggle(i)}
          >
            <div
              className={
                "relative h-full overflow-hidden " +
                (tree ? "rounded-md" : "rounded-sm border-t-[7px]")
              }
              style={{
                backgroundColor:
                  "color-mix(in srgb," + color + " 12%, transparent)",
                borderColor: color,
              }}
            >
              <svg
                className="absolute inset-0 h-full w-full"
                style={{
                  opacity: active === null || active === i ? 0.52 : 0.1,
                  maskImage: tree
                    ? "linear-gradient(transparent 12%,black)"
                    : "linear-gradient(black,transparent)",
                }}
              >
                <defs>
                  <TextureTile id={pid} index={i} ink={color} />
                </defs>
                <rect width="100%" height="100%" fill={"url(#" + pid + ")"} />
              </svg>
              {tile && tile.width > 22 && tile.height > 21 && (
                <div className="relative grid px-2 py-1.5">
                  <span className="truncate font-medium">{p.label}</span>
                  {tile.height > 32 && <span>{shareText(p, total)}</span>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Map numbered axes to the legend so long merchant names can't collide.
function Radar({ parts, active, highlight, toggle }: Selection) {
  const max = parts.reduce((m, r) => (r.value > m ? r.value : m), 0n);
  function at(i: number, r: number) {
    const angle = (2 * Math.PI * i) / parts.length - Math.PI / 2;
    return { x: r * Math.cos(angle), y: r * Math.sin(angle) };
  }
  const vertices = parts.map((part, i) => at(i, 90 * ratio(part.value, max)));
  const polygon = (points: typeof vertices) =>
    points.map(({ x, y }) => x + "," + y).join(" ");
  return (
    <div>
      <svg
        viewBox="-118 -118 236 236"
        className="mx-auto block w-full max-w-60"
        aria-hidden
        onPointerLeave={() => highlight(null)}
      >
        <g stroke="var(--border)" fill="none">
          {[0.25, 0.5, 0.75, 1].map((t) => (
            <polygon
              key={t}
              points={polygon(parts.map((_, i) => at(i, 90 * t)))}
            />
          ))}
          {parts.map((_, i) => {
            const { x, y } = at(i, 90);
            return (
              <line
                key={i}
                x1={0}
                y1={0}
                x2={x}
                y2={y}
                stroke={active === i ? "var(--foreground)" : undefined}
              />
            );
          })}
        </g>
        <polygon
          points={polygon(vertices)}
          fill="var(--info)"
          fillOpacity=".13"
          stroke="var(--info)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {vertices.map(({ x, y }, i) => {
          const label = at(i, 105);
          return (
            <g
              key={i}
              className="cursor-pointer"
              onPointerEnter={() => highlight(i)}
              onClick={() => toggle(i)}
            >
              <circle
                cx={x}
                cy={y}
                r={active === i ? 6 : 4}
                fill={colors[i]}
                stroke="var(--card)"
                strokeWidth="1.5"
              />
              <circle cx={x} cy={y} r="10" fill="transparent" />
              <text
                x={label.x}
                y={label.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="12"
                fill={
                  active === i ? "var(--foreground)" : "var(--muted-foreground)"
                }
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="text-center text-muted-foreground">
        Outer ring · {amount(parts[0], max)}
      </div>
    </div>
  );
}

export function Composition({ rows, kind }: Series & { kind: Kind }) {
  const parts = foldParts(rows);
  const total = totalOf(parts);
  const [hover, highlight] = useState<number | null>(null);
  const [selected, pick] = useState<string | null>(null);
  const chosen = parts.findIndex((r) => r.id === selected);
  const active =
    hover !== null && hover < parts.length ? hover : chosen < 0 ? null : chosen;
  const selection = {
    parts,
    total,
    active,
    highlight,
    toggle: (i: number) => pick(i === chosen ? null : parts[i].id),
  };
  return (
    <div className="min-w-0 space-y-3">
      {kind === "radar" ? (
        <Radar {...selection} />
      ) : kind === "treemap" || kind === "segmented" ? (
        <Bands {...selection} tree={kind === "treemap"} />
      ) : (
        <Polar {...selection} kind={kind} />
      )}
      <div className="grid min-w-0 gap-x-4 @min-[32rem]/plot:grid-cols-2">
        {parts.map((p, i) => (
          <Button
            key={i}
            variant="ghost"
            size="xs-multiline"
            aria-pressed={chosen === i}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-sm px-0.5 py-1 text-xs font-normal data-[highlight=true]:bg-muted/60 pointer-coarse:min-h-10 pointer-coarse:after:min-h-0"
            data-highlight={i === active}
            onPointerEnter={() => highlight(i)}
            onPointerLeave={() => highlight(null)}
            onFocus={() => highlight(i)}
            onBlur={() => highlight(null)}
            onClick={() => selection.toggle(i)}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-xs"
                style={{ background: colors[i] }}
              />
              {kind === "radar" && (
                <span className="text-muted-foreground">{i + 1}</span>
              )}
              <span
                className={
                  chosen === i ? "wrap-anywhere text-left" : "truncate"
                }
                title={p.label}
              >
                {p.label}
              </span>
            </span>
            <span className="flex max-w-[10rem] flex-wrap justify-end gap-x-2 text-right wrap-anywhere">
              <span className="text-muted-foreground">
                {shareText(p, total)}
              </span>
              <span className="font-medium">{amount(p)}</span>
            </span>
          </Button>
        ))}
      </div>
      {kind !== "donut" && (
        <div className="flex flex-wrap justify-between gap-x-2 border-t border-dotted border-border pt-2">
          <span className="text-muted-foreground">Total</span>
          <span className="font-medium wrap-anywhere">
            {amount(parts[0], total)}
          </span>
        </div>
      )}
    </div>
  );
}
