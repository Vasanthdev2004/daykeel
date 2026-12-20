"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { cn } from "@/shell/lib/utils";
import { localDay } from "../lib/agent-actions";
import {
  whatIf,
  type NextStep,
  type WhatIf,
  type WhatIfPoint,
} from "../lib/agent-answers";
import {
  balanceAt,
  itemsOn,
  monthOf,
  monthsBetween,
  sameMonth,
  targets,
  weeks,
  type Month,
} from "../lib/cash-calendar";
import { formatAmount } from "../lib/currencies";
import type { Posting } from "../lib/forecast";
import type { Scenario } from "../lib/scenarios";
import { dateLabel, isoDay, receipt } from "../lib/transactions";
import { AgentProposal } from "./agent-proposal";
import { useWork } from "./context";

const sampleToday = "2027-03-01";
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthName = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const tint = {
  good: "bg-[color-mix(in_srgb,var(--mint)_14%,transparent)]",
  bad: "bg-[color-mix(in_srgb,var(--red)_11%,transparent)]",
};

// An item that can move on the calendar, and every day it can move to.
type Mover = {
  posting: Posting;
  dial: WhatIf;
  points: Map<number, WhatIfPoint>;
};

/** The plan as a month of days. Each day shows its closing balance and what
 * lands on it. The purchase and the next expected payment can be dragged, or
 * picked up and placed, on another day: every day it can go to turns green
 * where the reserve holds and red where it breaks, and the month redraws for
 * the day under the pointer. Every position is a what-if dial point computed
 * on this device. Dropping opens the usual proposal card, which changes
 * nothing until approved. */
export function CashCalendar({
  openPlan,
  tryCopy,
}: {
  openPlan: () => void;
  tryCopy?: (patch: Partial<Scenario>, name: string) => void;
}) {
  const { l, p, f, t, show, notify, accountName } = useWork();
  const personal = l.space === "Personal";
  const todayIso = personal ? localDay() : sampleToday;
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const when = (day: number) => (personal ? dateLabel(day) : "Mar " + day);
  const series = useMemo(() => (f.blocked ? [] : f.series), [f]);
  const dials = useMemo(() => whatIf(l, p, ["cashflow", "income"]), [l, p]);
  const [chosen, choose] = useState<NextStep>();
  const [moving, setMoving] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [shown, setShown] = useState<Month>(() => monthOf(todayIso));
  const dropped = useRef(false);
  const approval = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chosen) return;
    approval.current?.focus({ preventScroll: true });
    approval.current?.scrollIntoView({ block: "nearest" });
  }, [chosen]);

  const months = useMemo(() => {
    if (!personal || !series.length) return [monthOf(sampleToday)];
    const first = isoDay(series[0].day);
    const last = isoDay(series.at(-1)!.day);
    return monthsBetween(
      first < todayIso ? first : todayIso,
      last > todayIso ? last : todayIso,
    );
  }, [personal, series, todayIso]);
  const index = Math.max(
    0,
    months.findIndex((m) => sameMonth(m, shown)),
  );
  const month = months[index];

  const movers = useMemo(() => {
    const out: Mover[] = [];
    const payment = personal
      ? receipt(l.transactions, p.personal?.paymentId)?.id
      : undefined;
    for (const dial of dials) {
      const id =
        dial.id === "purchase-day"
          ? "purchase"
          : dial.id === "payment-day"
            ? personal
              ? payment && "tx:" + payment
              : "invoice"
            : undefined;
      const posting = id && series.find((point) => point.id === id);
      if (posting) out.push({ posting, dial, points: targets(dial, personal) });
    }
    return out;
  }, [dials, series, personal, l.transactions, p.personal?.paymentId]);

  if (f.blocked)
    return (
      <Card title="Calendar" data-calendar="">
        <p className="text-sm text-muted-foreground">
          Add a rate for {f.blocked.label} ({f.blocked.currency}) to see your
          day-by-day balance.
        </p>
      </Card>
    );

  const mover = movers.find((m) => m.posting.id === moving);
  const preview = mover && hover !== null ? mover.points.get(hover) : undefined;
  const view = preview
    ? {
        series: preview.series,
        low: preview.low,
        lowDay: preview.lowDay,
        safe: preview.safe,
        gap: preview.gap,
      }
    : {
        series,
        low: f.lowest.balance,
        lowDay: f.lowest.day,
        safe: !f.breach,
        gap: f.gap,
      };
  const rows = weeks(month, personal);
  const agenda = rows
    .flat()
    .flatMap((cell) => (cell.day === null ? [] : itemsOn(series, cell.day)));
  const belowDays = rows.flat().filter((cell) => {
    if (cell.day === null) return false;
    const balance = balanceAt(view.series, cell.day);
    return balance !== null && balance < l.reserve;
  }).length;

  function start(id: string) {
    choose(undefined);
    setHover(null);
    setMoving(id);
    // Show the month the item sits in.
    const m = movers.find((x) => x.posting.id === id);
    if (m && personal) setShown(monthOf(isoDay(m.posting.day)));
  }
  function stop() {
    setMoving(null);
    setHover(null);
  }
  function drop(day: number) {
    if (!mover) return;
    const point = mover.points.get(day);
    const current = mover.dial.points[mover.dial.current];
    stop();
    if (point && point !== current) choose(point.step);
  }
  const verb = (m: Mover) =>
    m.dial.id === "payment-day" ? "a later day for " : "a day for ";

  return (
    <div
      className="space-y-3.5"
      data-calendar=""
      onKeyDown={(e) => {
        if (e.key === "Escape" && moving) {
          e.stopPropagation();
          stop();
        }
      }}
    >
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground max-md:sr-only">
            Calendar
          </span>{" "}
          {personal ? accountName : l.space} · {t.name}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-1 max-md:w-full max-md:justify-between">
            <Button
              size="icon-lg"
              variant="ghost"
              aria-label="Previous month"
              disabled={index === 0}
              onClick={() => setShown(months[index - 1])}
            >
              <ChevronLeft />
            </Button>
            <h2
              className="min-w-40 text-center text-2xl font-semibold tracking-tight sm:text-3xl"
              data-calendar-month=""
            >
              {monthName.format(Date.UTC(month.year, month.month, 1))}
            </h2>
            <Button
              size="icon-lg"
              variant="ghost"
              aria-label="Next month"
              disabled={index === months.length - 1}
              onClick={() => setShown(months[index + 1])}
            >
              <ChevronRight />
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="max-md:hidden"
            onClick={openPlan}
          >
            Open the plan
          </Button>
        </div>
      </header>

      <div
        role="status"
        data-calendar-status={view.safe ? "holds" : "short"}
        className={cn(
          "flex items-start gap-2.5 rounded-2xl border border-border/80 p-3 wrap-anywhere transition-colors duration-200 sm:px-4",
          preview ? (view.safe ? tint.good : tint.bad) : "bg-card/70",
        )}
      >
        {view.safe ? (
          <ShieldCheck className="good mt-0.5 size-5 shrink-0" />
        ) : (
          <ShieldAlert className="bad mt-0.5 size-5 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium">
            {mover
              ? preview
                ? preview.step.label +
                  (view.safe
                    ? ": your reserve holds."
                    : ": " + money(view.gap) + " below your reserve.")
                : "Choose " + verb(mover) + mover.posting.label + "."
              : view.safe
                ? "Your " + money(l.reserve) + " reserve holds all month."
                : belowDays +
                  (belowDays === 1 ? " day" : " days") +
                  " below your " +
                  money(l.reserve) +
                  " reserve."}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {mover && !preview
              ? "Green days keep your " +
                money(l.reserve) +
                " reserve. Red days break it." +
                (mover.dial.id === "payment-day"
                  ? " This only tests the plan."
                  : "")
              : "Lowest " +
                money(view.low) +
                " on " +
                when(view.lowDay) +
                (preview ? "." : ". Select a day to see its calculation.")}
          </p>
        </div>
        {mover && (
          <Button size="sm" variant="ghost" onClick={stop}>
            <X /> Cancel
          </Button>
        )}
      </div>

      {movers.length > 0 && (
        <div
          role="group"
          aria-label="Move on the calendar"
          className="flex items-center gap-2 sm:flex-wrap"
        >
          <span className="shrink-0 text-xs text-muted-foreground">
            <span className="sm:hidden">Move</span>
            <span className="max-sm:hidden">Drag or pick up</span>
          </span>
          {movers.map((m) => (
            <Button
              key={m.posting.id}
              size="sm"
              className="min-w-0 max-w-full gap-1 max-sm:h-12 max-sm:flex-1 max-sm:flex-col max-sm:gap-0 max-sm:px-1.5 max-sm:text-[13px] sm:h-8"
              aria-label={m.posting.label + " · " + when(m.posting.day)}
              variant={moving === m.posting.id ? "secondary" : "outline"}
              aria-pressed={moving === m.posting.id}
              onClick={() =>
                moving === m.posting.id ? stop() : start(m.posting.id)
              }
            >
              <GripVertical className="max-sm:hidden" />
              <span className="max-w-full truncate">{m.posting.label}</span>
              <span className="shrink-0 tabular-nums max-sm:text-xs max-sm:text-muted-foreground">
                <span className="max-sm:sr-only"> · </span>
                {when(m.posting.day)}
              </span>
            </Button>
          ))}
        </div>
      )}

      {chosen && (
        <div ref={approval} tabIndex={-1} className="scroll-my-3 outline-none">
          <AgentProposal
            key={chosen.id + ":" + chosen.question}
            action={chosen.action}
            question={chosen.question}
            test={
              chosen.test ? { name: chosen.label, copy: tryCopy } : undefined
            }
            onDone={(note) => {
              choose(undefined);
              if (note) notify(note);
            }}
          />
        </div>
      )}

      <section aria-labelledby="calendar-days" className="space-y-2">
        <h3 id="calendar-days" className="sr-only">
          Days of {monthName.format(Date.UTC(month.year, month.month, 1))}
        </h3>
        <div
          className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground sm:gap-1.5"
          aria-hidden
        >
          {weekdays.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div
          className="grid grid-cols-7 gap-1 sm:gap-1.5"
          data-calendar-grid=""
          onMouseLeave={() => mover && setHover(null)}
        >
          {rows.flat().map((cell) => {
            const day = cell.day;
            const balance = day === null ? null : balanceAt(view.series, day);
            const items = day === null ? [] : itemsOn(series, day);
            const below = balance !== null && balance < l.reserve;
            const target =
              mover && day !== null ? mover.points.get(day) : undefined;
            const here = mover && day === mover.posting.day;
            const isToday = cell.iso === todayIso;
            const lowest = day !== null && day === view.lowDay;
            const label =
              day === null
                ? ""
                : target
                  ? target.step.label +
                    ": lowest " +
                    money(target.low) +
                    (target.safe
                      ? ", reserve holds"
                      : ", " + money(target.gap) + " below reserve")
                  : when(day) +
                    (balance === null
                      ? ""
                      : ", balance " +
                        money(balance) +
                        (below ? ", below reserve" : "")) +
                    items
                      .map(
                        (x) =>
                          ", " +
                          x.label +
                          " " +
                          (x.delta > 0n ? "+" : "−") +
                          money(x.delta < 0n ? -x.delta : x.delta),
                      )
                      .join("");
            return (
              <div
                key={cell.iso}
                data-calendar-day={cell.iso}
                data-target={
                  target ? (target.safe ? "safe" : "short") : undefined
                }
                data-below={below || undefined}
                className={cn(
                  "relative flex min-h-12 min-w-0 flex-col rounded-xl border border-border/70 p-1 text-start transition-[background-color,box-shadow,opacity] duration-200 sm:min-h-[clamp(76px,9vh,110px)]",
                  !cell.inMonth && "border-transparent opacity-35",
                  cell.inMonth && "bg-card/60",
                  below && !target && tint.bad,
                  mover && !target && !here && "opacity-40",
                  target && (target.safe ? tint.good : tint.bad),
                  target &&
                    hover === day &&
                    (target.safe
                      ? "ring-2 ring-[var(--mint)]"
                      : "ring-2 ring-[var(--red)]"),
                  isToday && !target && "ring-2 ring-primary/70",
                )}
                onDragOver={(e) => {
                  if (!target || day === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (hover !== day) setHover(day);
                }}
                onDrop={(e) => {
                  if (!target || day === null) return;
                  e.preventDefault();
                  dropped.current = true;
                  drop(day);
                }}
              >
                {day !== null && (
                  <InlineButton
                    aria-label={label}
                    disabled={mover ? !target : balance === null}
                    className="absolute inset-0 rounded-xl hover:bg-accent/40 focus-visible:outline-offset-2"
                    onClick={() => (mover ? drop(day) : show(day))}
                    onMouseEnter={() => target && setHover(day)}
                    onFocus={() => target && setHover(day)}
                  />
                )}
                <div
                  className="pointer-events-none relative flex items-start justify-center gap-1 sm:justify-between"
                  aria-hidden
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full text-[13px] tabular-nums sm:text-xs",
                      isToday &&
                        "bg-primary font-semibold text-primary-foreground",
                    )}
                  >
                    {Number(cell.iso.slice(8))}
                  </span>
                  {balance !== null && (
                    <span
                      className={cn(
                        "hidden truncate pt-1 text-[11px] tabular-nums sm:block",
                        below ? "bad" : "text-muted-foreground",
                      )}
                    >
                      {money(balance)}
                    </span>
                  )}
                </div>
                {lowest && (
                  <span
                    className="pointer-events-none relative mt-0.5 hidden w-fit rounded-full bg-muted px-1.5 text-[10px] font-medium sm:block"
                    aria-hidden
                  >
                    Lowest
                  </span>
                )}
                <div
                  className="pointer-events-none relative mt-auto hidden flex-col gap-1 pt-1 sm:flex"
                  aria-hidden
                >
                  {items.slice(0, 3).map((x) => {
                    const m = movers.find((y) => y.posting.id === x.id);
                    const income = x.delta > 0n;
                    const body = (
                      <>
                        <span className="flex w-full min-w-0 items-center gap-0.5">
                          {m && (
                            <GripVertical className="-ms-0.5 size-3 shrink-0 opacity-60" />
                          )}
                          <span className="line-clamp-2 min-w-0 flex-1 font-medium wrap-anywhere whitespace-normal">
                            {x.label}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "max-w-full truncate tabular-nums",
                            income ? "good" : "text-muted-foreground",
                          )}
                        >
                          {income ? "+" : "−"}
                          {money(income ? x.delta : -x.delta)}
                        </span>
                      </>
                    );
                    const chip = cn(
                      "flex w-full flex-col items-start rounded-md border px-1.5 py-1 text-start text-[11px] leading-tight",
                      income
                        ? "border-[color-mix(in_srgb,var(--mint)_35%,transparent)] bg-[color-mix(in_srgb,var(--mint)_10%,transparent)]"
                        : "border-border/80 bg-background/80",
                    );
                    return (
                      <motion.div
                        key={x.id}
                        layoutId={"calendar:" + x.id}
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 36,
                        }}
                      >
                        {m ? (
                          <InlineButton
                            draggable
                            tabIndex={-1}
                            aria-hidden
                            className={cn(
                              chip,
                              "cursor-grab gap-0 border-dashed font-normal hover:no-underline active:cursor-grabbing",
                              mover
                                ? "pointer-events-none"
                                : "pointer-events-auto hover:bg-accent",
                              moving === x.id && "opacity-50",
                            )}
                            onClick={() => start(x.id)}
                            onDragStart={(e) => {
                              dropped.current = false;
                              e.dataTransfer.setData("text/plain", x.id);
                              e.dataTransfer.effectAllowed = "move";
                              // Change the page after the drag has begun.
                              setTimeout(() => start(x.id));
                            }}
                            onDragEnd={() => {
                              if (!dropped.current) stop();
                            }}
                          >
                            {body}
                          </InlineButton>
                        ) : (
                          <div className={chip}>{body}</div>
                        )}
                      </motion.div>
                    );
                  })}
                  {items.length > 3 && (
                    <span className="text-[10px] text-muted-foreground">
                      +{items.length - 3} more
                    </span>
                  )}
                  {mover && target && hover === day && !here && (
                    <div className="flex w-full items-center gap-1 rounded-md border border-dashed border-foreground/50 bg-background/80 px-1.5 py-0.5 text-[11px] leading-tight font-medium">
                      <span className="min-w-0 flex-1 truncate">
                        {mover.posting.label}
                      </span>
                    </div>
                  )}
                </div>
                {items.length > 0 && (
                  <div
                    className="pointer-events-none relative mt-auto flex flex-wrap justify-center gap-0.5 pb-1 sm:hidden"
                    aria-hidden
                  >
                    {items.slice(0, 4).map((x) => (
                      <span
                        key={x.id}
                        className={cn(
                          "size-1.5 rounded-full",
                          x.delta > 0n
                            ? "bg-[var(--mint)]"
                            : "bg-foreground/60",
                        )}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {agenda.length > 0 && (
          // A phone has no room for chips in the days: the month's items
          // follow the grid, each opening its day.
          <ul
            className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/80 bg-card/70 sm:hidden"
            data-calendar-agenda=""
          >
            {agenda.map((x) => {
              const income = x.delta > 0n;
              return (
                <li key={x.id + ":" + x.day}>
                  <Button
                    size="multiline"
                    variant="ghost"
                    onClick={() => show(x.day)}
                    className="w-full gap-3 rounded-none border-0 px-4 py-3 text-start font-normal"
                  >
                    <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                      {when(x.day)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {x.label}
                      </span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        Balance after {money(x.balance)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "max-w-[42%] text-end text-sm font-medium wrap-anywhere tabular-nums",
                        income ? "good" : x.balance < l.reserve ? "bad" : "",
                      )}
                    >
                      {income ? "+" : "−"}
                      {money(income ? x.delta : -x.delta)}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div
          className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground"
          aria-hidden
        >
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-3 rounded",
                tint.good,
                "border border-[var(--mint)]",
              )}
            />
            Reserve holds
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                "size-3 rounded",
                tint.bad,
                "border border-[var(--red)]",
              )}
            />
            Below reserve
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-full bg-primary" />
            Today
          </span>
        </div>
      </section>
    </div>
  );
}
