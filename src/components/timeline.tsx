import { AnimatedAmount } from "./animated-amount";
import { CashDetailLayer } from "./cash-detail";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { type Posting } from "@/lib/forecast";
import { Badge } from "@/shell/components/ui/badge";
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
import { cn } from "@/shell/lib/utils";
import { useId, useRef, useState, useLayoutEffect } from "react";
import {
  ArrowDownLeft,
  ArrowRightLeft,
  Camera,
  House,
  Laptop,
  type LucideIcon,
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
import { blocks } from "../lib/layout-language";
import { money } from "../lib/money";
import { spaces } from "../lib/ledger";
import { tryDate } from "../lib/scenarios";

// Adapted from apps/web/src/components/usage/UsagePage.tsx
// @ 0cf50e1. MIT, see LICENSE.shell.
export function Timeline() {
  const { p, l, f, baseline, edit, show, compare, t, update, begin, end } =
    useWork();
  const invoiceEventId = useId();
  const phone = useMediaQuery("(max-width: 979px), (pointer: coarse)");
  const [details, setDetails] = useState<{
    id: Posting["id"];
    x: string;
    y: string;
  } | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const invoiceHandle = useRef<HTMLButtonElement>(null);
  const marker = useRef<HTMLButtonElement>(null);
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
  // Keep the chart above the sheet as the advance changes. Only scroll this
  // workspace column and restore the user's reading position on dismissal.
  const peeking = phone && !!details && view === "chart" && !f.blocked;
  useLayoutEffect(() => {
    if (!peeking) return;
    const track = anchor.current?.closest<HTMLElement>(".track");
    const scroller = track?.closest<HTMLElement>("[data-work-scroll]");
    if (!scroller || !track) return;
    const previous = scroller.scrollTop;
    const extra = scroller.style.paddingBottom;
    scroller.style.paddingBottom = "50dvh";
    const card = track.closest(".timeline");
    function align() {
      if (!scroller || !track) return;
      const top = scroller.getBoundingClientRect().top + 6;
      const bottom = window.innerHeight * 0.47 - 31;
      const offset = Math.max(
        track.getBoundingClientRect().bottom - bottom,
        (card?.getBoundingClientRect().top ?? top) - top,
      );
      scroller.scrollTop = Math.max(0, scroller.scrollTop + offset);
    }
    align();
    window.addEventListener("resize", align);
    return () => {
      window.removeEventListener("resize", align);
      scroller.style.paddingBottom = extra;
      scroller.scrollTop = previous;
    };
  }, [peeking]);
  if (f.blocked || baseline.blocked) return null;
  const invoice = f.series.find((row) => row.id === "invoice")!;
  const low = f.breach;
  const selected = details && f.series.find((row) => row.id === details.id);
  const mark =
    low ||
    selected ||
    (p.early > 0n && !t.code.includes(blocks.counter)
      ? f.series.find((row) => row.id === "rent")
      : undefined);
  const inspect = (row: Posting, x: string, y: string) => {
    if (!phone) show(row.day);
    setDetails({ id: row.id, x, y });
  };
  const change = (day: number) =>
    edit(tryDate(p, "invoice", Math.max(1, Math.min(31, day))));
  const entries = f.series.filter((row) => row.id !== "opening");
  const events: Record<string, { label: string; icon: LucideIcon }> = {
    purchase: {
      label: spaces[l.space].item,
      icon: l.space === "Studio" ? Camera : Laptop,
    },
    rent: { label: "Rent", icon: House },
    invoice: { label: "Invoice", icon: ArrowDownLeft },
    renewal: { label: "Renewal", icon: ArrowRightLeft },
    advance: { label: "Advance", icon: ArrowDownLeft },
  };
  return (
    <Card
      title="Cash timeline"
      badge={
        t.code.includes(blocks.counter) && (
          <Badge variant="secondary" size="sm">
            {l.renewal ? "With renewal" : "Current plan"}
          </Badge>
        )
      }
      className={cn(
        "timeline group/timeline pb-3 sm:pb-3",
        peeking &&
          "[@media(max-height:879px)]:[&>[data-slot=card-header]]:hidden [@media(max-height:689px)]:[&_.final]:hidden",
        "@max-[420px]:[&>[data-slot=card-header]]:gap-1 @max-[420px]:[&>[data-slot=card-header]>div]:gap-1",
        "[@media(max-height:780px),(max-width:639px)]:py-2.5 [@media(max-height:780px),(max-width:639px)]:[&>[data-slot=card-content]]:mt-2",
      )}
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
          <span
            className={
              low || peeking
                ? "text-lg font-medium leading-tight tabular-nums"
                : "text-2xl font-semibold leading-tight tabular-nums [@media(max-height:780px),(max-width:639px)]:text-xl"
            }
          >
            <AnimatedAmount text={money(f.final)} />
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
              className="pointer-events-none absolute -top-2 border-l border-dashed border-info-foreground/60"
              style={{
                left: left(p.invoice),
                height: `calc(${top(invoice.balance)} + 8px)`,
              }}
            />
            <Button
              variant="outline"
              size="compact"
              className="absolute -top-9 z-3 touch-none cursor-grab select-none border-info-foreground/40 bg-popover text-xs! tabular-nums shadow-xs hover:border-info-foreground active:cursor-grabbing active:border-info-foreground dark:bg-popover"
              ref={invoiceHandle}
              role="slider"
              aria-label="Invoice date"
              aria-controls={invoiceEventId}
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
              <GripVertical
                aria-hidden
                className="size-3.5 text-info-foreground"
              />{" "}
              Invoice · Mar {p.invoice}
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
                    onClick={() =>
                      row === mark
                        ? inspect(row, left(row.day), top(row.balance))
                        : show(row.day)
                    }
                    aria-haspopup={row === mark ? "dialog" : undefined}
                    className={cn(
                      "node group absolute grid size-6 -translate-1/2 cursor-pointer place-items-center rounded-full",
                      row === mark && "after:absolute after:-inset-2.5",
                    )}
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
            {details && (
              <span
                aria-hidden
                ref={anchor}
                className="pointer-events-none absolute size-px"
                style={{ left: details.x, top: details.y }}
              />
            )}
            {mark && (
              <Button
                ref={marker}
                variant={low ? "destructive-outline" : "outline"}
                size="compact"
                aria-haspopup="dialog"
                aria-expanded={!!selected}
                className={cn(
                  "absolute z-1 bg-popover text-xs! font-medium tabular-nums transition-colors dark:bg-popover",
                  selected &&
                    "motion-safe:transition-[top,color,border-color] motion-safe:duration-150",
                  low
                    ? "breach-label"
                    : "reserve-held border-success-foreground/45 text-success-foreground",
                )}
                style={{
                  left: left(mark.day),
                  top: top(mark.balance),
                  backgroundColor: "var(--popover)",
                  transform: `translate(-${left(mark.day)}, ${parseFloat(top(mark.balance)) > 50 ? "-145%" : "45%"})`,
                }}
                onClick={() => inspect(mark, left(mark.day), top(mark.balance))}
              >
                Mar {mark.day} · {money(mark.balance)}
              </Button>
            )}
          </>
        )}
      </UsageProviderChart>
      <dl className="mt-3 flex flex-wrap gap-1 border-t border-border/70 pt-1.5 [@media(max-height:780px),(max-width:639px)]:mt-1.5">
        {entries.map((row) => {
          const event = events[row.id];
          const Icon = event?.icon;
          const movable = row.id === "invoice" && view === "chart";
          return (
            <div
              key={row.id}
              id={movable ? invoiceEventId : undefined}
              className={cn(
                "@container/event relative flex min-w-0 flex-1 basis-[18%] flex-col gap-0.5 rounded-md p-1.5 hover:bg-accent/50 @max-[620px]:basis-[30%]",
                movable &&
                  "ring-1 ring-info-foreground/40 ring-inset group-has-[[role=slider]:is(:hover,:active,:focus-visible)]/timeline:bg-info/8 group-has-[[role=slider]:is(:hover,:active,:focus-visible)]/timeline:ring-info-foreground",
              )}
            >
              <dt className="flex flex-wrap items-baseline gap-x-1 text-xs text-muted-foreground @max-[110px]/event:text-2xs @min-[126px]/event:ps-6">
                {Icon && (
                  <Icon
                    aria-hidden
                    className="absolute top-1/2 left-2 hidden size-4 -translate-y-1/2 text-icon-muted @min-[126px]/event:block"
                  />
                )}
                <span className="wrap-anywhere">
                  {event?.label ?? row.label}
                </span>{" "}
                <span className="whitespace-nowrap tabular-nums">
                  · Mar {row.day}
                </span>
              </dt>
              <dd className="text-base font-medium tabular-nums @max-[110px]/event:text-sm @min-[126px]/event:ps-6">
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
                    <AnimatedAmount
                      text={(row.delta > 0n ? "+" : "") + money(row.delta)}
                    />
                  </span>
                </InlineButton>
              </dd>
            </div>
          );
        })}
      </dl>
      <CashDetailLayer
        phone={phone}
        open={!!selected && view === "chart"}
        posting={selected ?? undefined}
        anchor={anchor}
        close={() => setDetails(null)}
        restore={() => marker.current ?? invoiceHandle.current}
      />
    </Card>
  );
}
