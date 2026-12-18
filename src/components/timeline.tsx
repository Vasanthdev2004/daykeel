import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "@/shell/components/ui/menu";
import {
  UsageProviderChart,
  seriesColors,
} from "@/shell/components/usage/UsageProviderChart";
import { ViewSwitch } from "@/visuals/charts/ViewSwitch";
import { DefaultLegend } from "@/visuals/charts/DefaultLegend";
import { useSeriesVisibility } from "@/visuals/charts/useSeriesVisibility";
import { useRef, useState } from "react";
import {
  GripVertical,
  ChartSpline,
  Table2,
  ArrowUpRight,
  Ellipsis,
  GitCompareArrows,
  Calculator,
  Pin,
  PinOff,
} from "lucide-react";
import { useWork } from "./context";
import { money } from "../lib/money";
import { spaces } from "../lib/ledger";
import { tryDate } from "../lib/scenarios";

// Adapted from apps/web/src/components/usage/UsagePage.tsx
// @ 0cf50e1. MIT, see LICENSE.shell.
export function Timeline() {
  const { p, l, f, baseline, edit, show, compare, t, update, begin, end } =
    useWork();
  const drag = useRef<{ origin: number; day: number; width: number } | null>(
    null,
  );
  const [view, setView] = useState<"chart" | "table">("chart");
  const changed =
    !!p.early ||
    p.purchase !== 8 ||
    p.invoice !== 5 ||
    p.price !== spaces[l.space].price;
  const { hiddenSeries, toggleSeries } = useSeriesVisibility(
    changed ? ["Projected", "Original", "Reserve"] : ["Projected", "Reserve"],
  );
  if (f.blocked || baseline.blocked) return null;
  const invoice = f.series.find((row) => row.id === "invoice")!;
  const low = f.breach;
  const change = (day: number) =>
    edit(tryDate(p, "invoice", Math.max(1, Math.min(31, day))));
  const entries = f.series.filter((row) => row.id !== "opening");
  const labels: Record<string, string> = {
    purchase: spaces[l.space].item,
    rent: "Rent",
    invoice: "Invoice",
    renewal: "Renewal",
    advance: "Advance",
    opening: "Opening",
  };
  return (
    <Card
      title="Cash timeline"
      className="timeline pb-3 sm:pb-3"
      actions={
        <>
          {changed && (
            <Button
              size="compact"
              aria-label="Review changes"
              variant="ghost-muted"
              onClick={compare}
            >
              <span className="@max-[460px]:hidden">Review changes</span>{" "}
              <ArrowUpRight />
            </Button>
          )}
          <ViewSwitch
            label="Timeline view"
            value={view}
            onChange={setView}
            options={[
              { value: "chart", label: "Chart", icon: <ChartSpline /> },
              { value: "table", label: "Daily balances", icon: <Table2 /> },
            ]}
          />
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label="Plan actions"
                  size="icon-xs"
                  variant="outline"
                />
              }
            >
              <Ellipsis aria-hidden="true" className="size-4" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={compare}>
                <GitCompareArrows />
                Compare with original
              </MenuItem>
              <MenuItem onClick={() => show(12)}>
                <Calculator />
                March 12 calculation
              </MenuItem>
              <MenuSeparator />
              <MenuItem onClick={() => update({ pinned: !t.pinned })}>
                {t.pinned ? <PinOff /> : <Pin />}
                {t.pinned ? "Unpin decision" : "Pin decision"}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <InlineButton
          className="final flex-col items-start gap-0.5 text-left"
          onClick={() => show(31)}
        >
          <span className="text-2xl font-semibold leading-tight tabular-nums">
            {money(f.final)}
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            March 31 balance
          </span>
        </InlineButton>
        {view === "chart" && (
          <DefaultLegend
            items={[
              {
                key: "Projected",
                label: "Projected",
                color: seriesColors.Projected,
                fixed: true,
              },
              ...(changed
                ? [
                    {
                      key: "Original",
                      label: "Original " + money(baseline.final),
                      color: seriesColors.Original,
                    },
                  ]
                : []),
              {
                key: "Reserve",
                label: money(l.reserve) + " reserve",
                color: seriesColors.Reserve,
              },
            ]}
            hiddenSeries={hiddenSeries}
            onItemClick={toggleSeries}
          />
        )}
      </div>
      <UsageProviderChart
        projected={f.series}
        original={
          changed && (view === "table" || !hiddenSeries.has("Original"))
            ? baseline.series
            : undefined
        }
        table={view === "table"}
        hideReserve={hiddenSeries.has("Reserve")}
        reserve={l.reserve}
        show={show}
      >
        {({ left, top }) => (
          <>
            <div
              className="pointer-events-none absolute -top-2 border-l border-dashed border-muted-foreground/60"
              style={{
                left: left(p.invoice),
                height: `calc(${top(invoice.balance)} + 8px)`,
              }}
            />
            <Button
              variant="outline"
              size="compact"
              className="absolute -top-9 z-3 touch-none cursor-grab select-none bg-popover text-xs! tabular-nums shadow-xs active:cursor-grabbing dark:bg-popover"
              role="slider"
              aria-label="Invoice date"
              aria-valuemin={1}
              aria-valuemax={31}
              aria-valuenow={p.invoice}
              aria-valuetext={"March " + p.invoice}
              title="Drag to move the invoice or use the arrow keys"
              style={{
                left: `clamp(4.25rem, ${left(p.invoice)}, 100% - 4.25rem)`,
                transform: "translateX(-50%)",
              }}
              onPointerDown={(e) => {
                begin();
                drag.current = {
                  origin: e.clientX,
                  day: p.invoice,
                  width:
                    e.currentTarget.parentElement!.getBoundingClientRect()
                      .width,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!drag.current || !drag.current.width) return;
                const date =
                  drag.current.day +
                  Math.round(
                    (30 * (e.clientX - drag.current.origin)) /
                      drag.current.width,
                  );
                if (date !== p.invoice) change(date);
              }}
              onLostPointerCapture={() => {
                drag.current = null;
                end();
              }}
              onKeyDown={(e) => {
                const d = (
                  {
                    ArrowLeft: p.invoice - 1,
                    ArrowRight: p.invoice + 1,
                    ArrowDown: p.invoice - 1,
                    ArrowUp: p.invoice + 1,
                    Home: 1,
                    End: 31,
                  } as Record<string, number>
                )[e.key];
                if (d) {
                  e.preventDefault();
                  change(d);
                }
              }}
            >
              <GripVertical size={14} /> Invoice · Mar {p.invoice}
            </Button>

            {f.series.map(
              (row, i, all) =>
                (row === low ||
                  row.id === "opening" ||
                  all[i + 1]?.day !== row.day) && (
                  <InlineButton
                    key={row.id}
                    aria-label={
                      row.label +
                      ", March " +
                      row.day +
                      ", " +
                      money(row.balance)
                    }
                    onClick={() => show(row.day)}
                    className="node group absolute grid size-6 -translate-1/2 cursor-pointer place-items-center rounded-full"
                    style={{
                      left: left(row.day),
                      top: top(row.balance),
                      color:
                        row.balance < l.reserve
                          ? "var(--red)"
                          : seriesColors.Projected,
                    }}
                  >
                    <span className="size-2 rounded-full border-2 border-current bg-card group-hover:bg-current group-focus-visible:bg-current" />
                  </InlineButton>
                ),
            )}
            {low && (
              <Button
                variant="destructive-outline"
                size="compact"
                className="breach-label absolute z-1 bg-popover text-xs! font-medium tabular-nums dark:bg-popover"
                style={{
                  left: left(low.day),
                  top: top(low.balance),
                  transform: `translate(-${left(low.day)}, ${parseFloat(top(low.balance)) > 50 ? "-145%" : "45%"})`,
                }}
                onClick={() => show(low.day)}
              >
                Mar {low.day} · {money(low.balance)}
              </Button>
            )}
          </>
        )}
      </UsageProviderChart>
      <dl className="mt-3 flex flex-wrap gap-y-2 border-t border-border/70 pt-2">
        {entries.map((row) => (
          <div
            key={row.id}
            className="group relative flex min-w-0 flex-1 basis-1/5 flex-col gap-0.5 rounded-md px-1.5 py-1.5 hover:bg-muted/40 @max-[520px]:basis-1/3"
          >
            <dt className="flex flex-wrap gap-x-1 text-xs text-muted-foreground @max-[440px]:text-2xs">
              <span>{labels[row.id] ?? row.label}</span>{" "}
              <span>· Mar {row.day}</span>
            </dt>
            <dd className="text-base font-medium tabular-nums @max-[440px]:text-sm">
              <InlineButton
                className="min-w-0 [--inline-button-text-align:left] [--inline-button-white-space:normal] break-all after:absolute after:inset-0 focus-visible:underline"
                aria-label={
                  row.label + " on March " + row.day + ", " + money(row.delta)
                }
                onClick={() => show(row.day)}
              >
                <span
                  className={
                    row.delta > 0n
                      ? "text-success-foreground"
                      : "text-foreground"
                  }
                >
                  {row.delta > 0n ? "+" : ""}
                  {money(row.delta)}
                </span>
              </InlineButton>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
