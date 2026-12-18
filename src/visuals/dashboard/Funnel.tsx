/* Adapted from Thesys packages/libraries/dashboard/src/components/
 * flow/Funnel/Funnel.tsx and shared/ViewSwitch @ ddaec48. MIT, see LICENSE.visuals. */
"use client";
import { useId, useState } from "react";
import { Button } from "@/shell/components/ui/button";
import { radioKeys } from "@/visuals/charts/ViewSwitch";
import { amount, ratio, TextureTile, type Series } from "./shared";

type Basis = "step" | "start";
const bases: { value: Basis; label: string }[] = [
  { value: "start", label: "From start" },
  { value: "step", label: "Step to step" },
];
function remaining(v: bigint, base: bigint) {
  if (!base) return "—";
  const tenths = (v * 1000n + base / 2n) / base;
  if (!tenths && v) return "<0.1%";
  if (tenths === 1000n && v !== base) return ">99.9%";
  return Number(tenths) / 10 + "%";
}

// Stand each block on a common baseline. Only the rate column changes
// basis. Heights stay comparable to the initial amount.
export function Funnel({ rows }: Series) {
  const [basis, choose] = useState<Basis>("start");
  const [active, highlight] = useState<number | null>(null);
  const id = useId();
  const top = rows[0].value;
  const col = 400 / rows.length;
  const edge = (i: number) => 120 - 116 * ratio(rows[i].value, top);
  return (
    <div className="space-y-3" onPointerLeave={() => highlight(null)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground">Remaining</span>
        <div
          className="inline-flex gap-0.5 rounded-lg bg-foreground/5 p-0.5"
          role="radiogroup"
          aria-label="Remaining amount relative to"
          onKeyDown={(e) => radioKeys(e, bases, basis, choose)}
        >
          {bases.map((o) => (
            <Button
              key={o.value}
              size="xs"
              variant="ghost-muted"
              role="radio"
              aria-checked={basis === o.value}
              tabIndex={basis === o.value ? 0 : -1}
              className="rounded-md text-xs aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-xs dark:aria-checked:bg-input/72"
              onClick={() => choose(o.value)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      <svg
        viewBox="0 0 400 120"
        preserveAspectRatio="none"
        aria-hidden
        className="block h-28 w-full border-b border-border"
      >
        <defs>
          <TextureTile id={id} ink="var(--info)" index={1} />
        </defs>
        {rows.map((r, i) => {
          const next = i + 1 < rows.length;
          const x0 = i * col,
            x1 = x0 + (next ? 0.58 : 1) * col,
            x2 = (i + 1) * col;
          const mid = (x1 + x2) / 2;
          const y = edge(i);
          const path = "M" + x0 + " " + y + " H" + x1 + " V120 H" + x0 + " Z";
          return (
            <g
              key={r.id}
              opacity={active === null || active === i ? 1 : 0.55}
              onPointerEnter={() => highlight(i)}
            >
              <path
                d={path}
                fill="var(--info)"
                fillOpacity={0.8 - (i * 0.36) / rows.length}
              />
              <path d={path} fill={"url(#" + id + ")"} />
              {next && (
                <path
                  d={
                    "M" +
                    x1 +
                    " " +
                    y +
                    " C" +
                    mid +
                    " " +
                    y +
                    " " +
                    mid +
                    " " +
                    edge(i + 1) +
                    " " +
                    x2 +
                    " " +
                    edge(i + 1) +
                    " V120 H" +
                    x1 +
                    " Z"
                  }
                  fill="var(--info)"
                  fillOpacity=".22"
                />
              )}
            </g>
          );
        })}
      </svg>
      <ol className="space-y-1">
        {rows.map((r, i) => (
          <li
            key={r.id}
            className="flex flex-wrap items-baseline gap-x-2 rounded-sm py-1 aria-current:bg-muted/50"
            aria-current={active === i ? true : undefined}
            onPointerEnter={() => highlight(i)}
          >
            <span className="text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 wrap-anywhere">{r.label}</span>
            <span className="ml-auto text-right font-medium wrap-anywhere">
              {amount(r)}
            </span>
            <span className="w-12 text-right text-muted-foreground">
              {remaining(
                r.value,
                basis === "start" || i === 0 ? top : rows[i - 1].value,
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
