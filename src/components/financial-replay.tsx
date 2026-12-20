"use client";

import { useEffect, useId, useState } from "react";
import {
  Calculator,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { useChartTouch } from "@/visuals/charts/useChartTouch";
import { Slider } from "@/shell/components/ui/slider";
import { cn } from "@/shell/lib/utils";
import { localDay } from "../lib/agent-actions";
import { monthOf, sameMonth } from "../lib/cash-calendar";
import { formatAmount } from "../lib/currencies";
import {
  replayDays,
  replayMonths,
  type ReplayDay,
} from "../lib/financial-replay";
import { dateLabel, dayNumber } from "../lib/transactions";
import { AnimatedAmount } from "./animated-amount";
import { useWork } from "./context";

const monthName = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function FinancialReplay() {
  const { l, t, f } = useWork();
  const personal = l.space === "Personal";
  const months = f.blocked ? [] : replayMonths(f.series, personal);
  const [selected, setSelected] = useState(() => monthOf(localDay()));
  const index = Math.max(
    0,
    months.findIndex((m) => sameMonth(m, selected)),
  );
  const month = months[index];
  if (f.blocked || !month) {
    return (
      <p
        className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground"
        data-financial-replay=""
      >
        {f.blocked
          ? "Add a rate for " +
            f.blocked.label +
            " (" +
            f.blocked.currency +
            ") to replay the forecast."
          : "Add a transaction or plan a purchase to replay your balance."}
      </p>
    );
  }
  const days = replayDays(f.series, month, personal);
  return (
    <div className="space-y-3" data-financial-replay="">
      <div className="flex items-center justify-between gap-2 sm:justify-center sm:gap-5">
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Previous month"
          disabled={!index}
          onClick={() => setSelected(months[index - 1])}
        >
          <ChevronLeft />
        </Button>
        <h3
          className="text-base font-semibold tracking-tight"
          data-replay-month=""
        >
          {monthName.format(Date.UTC(month.year, month.month, 1))}
        </h3>
        <Button
          size="icon-lg"
          variant="ghost"
          aria-label="Next month"
          disabled={index === months.length - 1}
          onClick={() => setSelected(months[index + 1])}
        >
          <ChevronRight />
        </Button>
      </div>
      <MonthPlayer
        key={[l.space, l.accountId, t.id, days[0].iso].join(":")}
        days={days}
      />
    </div>
  );
}

function MonthPlayer({ days }: { days: ReplayDay[] }) {
  const { l, show } = useWork();
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const last = days.length - 1;
  const frame = days[position];
  const firstDate = Number(days[0].iso.slice(8));
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const date = (d: ReplayDay) => dateLabel(dayNumber(d.iso));
  const previous = days.findLastIndex(
    (d, i) => i < position && d.events.length,
  );
  const next = days.findIndex((d, i) => i > position && d.events.length);
  const finished = position === last;
  const short = frame.low < l.reserve;
  const recovered = short && frame.balance >= l.reserve;
  const today = frame.events[0];
  const upcoming = days[next]?.events[0];
  const delay = (frame.events.length ? 1350 : 350) / speed;

  // Spend longer on days with postings. Never keep a timer across a seek,
  // pause, month change or navigation away from this view.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setPosition(position + 1);
      if (position + 1 === last) setPlaying(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [playing, delay, position, last]);

  function seek(index: number) {
    setPlaying(false);
    setPosition(index);
  }

  return (
    <>
      <div className="rounded-2xl border border-border/80 bg-card/70 p-3 sm:p-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="min-w-0"
            aria-live={playing ? "off" : "polite"}
            aria-atomic="true"
          >
            <p className="text-sm text-muted-foreground">
              <time
                className="font-medium text-foreground"
                dateTime={frame.iso}
                data-replay-date=""
              >
                {date(frame)}
              </time>{" "}
              · Closing balance
            </p>
            <p
              className={cn(
                "text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-4xl",
                frame.balance < l.reserve && "bad",
              )}
              data-replay-balance=""
            >
              <AnimatedAmount text={money(frame.balance)} />
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="text-sm max-sm:h-10"
            aria-label={"Inspect " + date(frame)}
            onClick={() => {
              setPlaying(false);
              show(frame.day);
            }}
          >
            <Calculator /> Inspect
          </Button>
        </header>
        <p
          className="mt-1 line-clamp-2 text-sm text-muted-foreground wrap-anywhere tabular-nums"
          data-replay-caption=""
        >
          {today
            ? today.label +
              " " +
              (today.delta > 0n ? "+" : "") +
              money(today.delta) +
              (frame.events.length > 1
                ? " · " + (frame.events.length - 1) + " more"
                : "")
            : upcoming
              ? "Next · " + date(days[next]) + " · " + upcoming.label
              : "No more changes this month"}
        </p>
        <BalanceChart
          days={days}
          position={position}
          reserve={l.reserve}
          seek={seek}
          glide={playing ? 170 / speed : 0}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs tabular-nums">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-4 border-t border-dashed border-current" />
            Reserve {money(l.reserve)}
          </span>
          <span
            className={cn("font-medium", short ? "bad" : "good")}
            data-replay-status=""
          >
            {short
              ? money(l.reserve - frame.low) +
                (recovered
                  ? " below before recovery"
                  : " below at lowest point")
              : frame.balance === l.reserve
                ? "At reserve"
                : money(frame.balance - l.reserve) + " above"}
          </span>
        </div>
        {last > 0 && (
          <>
            <Slider
              label="Replay date"
              value={position + firstDate}
              min={firstDate}
              max={firstDate + last}
              format={(value) => date(days[value - firstDate])}
              onChange={(value) => seek(value - firstDate)}
              onDragStart={() => setPlaying(false)}
            />
            <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-1">
              <Button
                size="icon-lg"
                variant="ghost"
                aria-label="Restart month"
                onClick={() => seek(0)}
              >
                <RotateCcw />
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  size="icon-xl"
                  variant="ghost"
                  aria-label="Previous event"
                  disabled={previous < 0}
                  onClick={() => seek(previous)}
                >
                  <SkipBack />
                </Button>
                <Button
                  size="icon-xl"
                  className="rounded-full"
                  aria-label={
                    playing
                      ? "Pause replay"
                      : finished
                        ? "Replay month"
                        : "Play replay"
                  }
                  onClick={() => {
                    if (finished) setPosition(0);
                    setPlaying(!playing);
                  }}
                >
                  {playing ? (
                    <Pause className="size-5 fill-current" />
                  ) : (
                    <Play className="size-5 fill-current" />
                  )}
                </Button>
                <Button
                  size="icon-xl"
                  variant="ghost"
                  aria-label="Next event"
                  disabled={next < 0}
                  onClick={() => seek(next)}
                >
                  <SkipForward />
                </Button>
              </div>
              <Button
                size="sm-pill"
                variant="secondary"
                className="min-w-11 justify-self-end text-sm tabular-nums max-sm:h-10"
                aria-label={"Playback speed " + speed + "×"}
                onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)}
              >
                {speed}×
              </Button>
            </div>
          </>
        )}
      </div>
      <section aria-label="Events this month">
        <h3 className="mb-2 mt-4 text-sm font-medium">Events this month</h3>
        {!days.some((day) => day.events.length) && (
          <p className="text-sm text-muted-foreground">
            No transactions this month.
          </p>
        )}
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/80 bg-card/70">
          {days.map((d, index) =>
            d.events.map((point, n) => (
              <li key={point.id + ":" + n}>
                <Button
                  size="multiline"
                  variant="ghost"
                  className={cn(
                    "w-full gap-3 rounded-none border-0 px-4 py-3 text-start font-normal",
                    position === index && "bg-accent",
                  )}
                  aria-current={position === index ? "date" : undefined}
                  onClick={() => seek(index)}
                  data-replay-event={point.id}
                >
                  <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                    {date(d)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {point.label}
                    </span>
                    <span
                      className={cn(
                        "block text-xs wrap-anywhere tabular-nums",
                        point.balance < l.reserve
                          ? "bad"
                          : "text-muted-foreground",
                      )}
                    >
                      Balance after {money(point.balance)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "max-w-[42%] text-end text-sm wrap-anywhere tabular-nums",
                      point.delta > 0n && "good",
                    )}
                  >
                    {point.delta > 0n && "+"}
                    {money(point.delta)}
                  </span>
                </Button>
              </li>
            )),
          )}
        </ul>
      </section>
    </>
  );
}

/** A step for each posting, including dips that recover before day's end.
 * Scale distances from the peak, keeping the money arithmetic in bigint. */
function BalanceChart({
  days,
  position,
  reserve,
  seek,
  glide,
}: {
  days: ReplayDay[];
  position: number;
  reserve: bigint;
  seek: (index: number) => void;
  glide: number;
}) {
  const id = useId();
  const last = days.length - 1;
  let min = reserve;
  let max = reserve;
  for (const d of days) {
    if (d.opening < min) min = d.opening;
    if (d.opening > max) max = d.opening;
    for (const { balance } of d.events) {
      if (balance < min) min = balance;
      if (balance > max) max = balance;
    }
  }
  const x = (index: number) => (last ? (index * 100) / last : 50);
  const y = (n: bigint) =>
    max === min ? 50 : 8 + (84 * Number(max - n)) / Number(max - min);
  const line =
    "M0 " +
    y(days[0].opening) +
    days
      .map((d, index) =>
        d.events.length
          ? "H" + x(index) + d.events.map((e) => "V" + y(e.balance)).join("")
          : "",
      )
      .join("") +
    "H100";
  const playhead = {
    left: x(position) + "%",
    transitionDuration: glide + "ms",
  };
  const floor = y(reserve);
  const current = days[position];
  function scrub(node: HTMLDivElement, clientX: number) {
    const rect = node.getBoundingClientRect();
    const nearest = Math.round(((clientX - rect.left) / rect.width) * last);
    seek(Math.max(0, Math.min(last, nearest)));
  }
  const touch = useChartTouch((e) => scrub(e.currentTarget, e.clientX));
  return (
    <div
      data-replay-chart=""
      aria-hidden
      className="relative mx-2 my-3 h-32 [touch-action:pan-y] select-none sm:h-44"
      style={{ cursor: last ? "ew-resize" : "default" }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || !last) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        if (event.pointerType === "touch") return touch.down(event);
        scrub(event.currentTarget, event.clientX);
      }}
      onPointerUp={touch.up}
      onPointerCancel={touch.cancel}
      onPointerMove={(event) => {
        if (event.pointerType === "touch") return touch.move(event);
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          scrub(event.currentTarget, event.clientX);
      }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none block size-full overflow-visible"
      >
        <defs>
          <linearGradient
            id={id}
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
            y1="0"
            y2="100"
          >
            <stop offset={floor / 100} stopColor="var(--mint)" />
            <stop offset={floor / 100} stopColor="var(--red)" />
          </linearGradient>
          <clipPath id={id + "-played"}>
            <rect width={x(position)} height="100" />
          </clipPath>
        </defs>
        <rect
          y={floor}
          width="100"
          height={100 - floor}
          fill="var(--red)"
          opacity="0.06"
        />
        <path
          d={"M0 " + floor + "H100"}
          stroke="currentColor"
          strokeDasharray="4 4"
          strokeOpacity=".5"
          vectorEffect="non-scaling-stroke"
        />
        <g
          fill="none"
          stroke={"url(#" + id + ")"}
          strokeWidth="2.25"
          strokeLinejoin="round"
        >
          <path d={line} opacity=".65" vectorEffect="non-scaling-stroke" />
          <path
            d={line}
            clipPath={"url(#" + id + "-played)"}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </svg>
      {days.map(
        (d, i) =>
          d.events.length > 0 && (
            <span
              key={d.day}
              className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: x(i) + "%",
                top: y(d.low) + "%",
                background: d.low < reserve ? "var(--red)" : "var(--mint)",
              }}
            />
          ),
      )}
      <span
        className="pointer-events-none absolute inset-y-0 w-px bg-foreground/50 motion-safe:transition-[left]"
        style={playhead}
      />
      <span
        className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground shadow-sm motion-safe:transition-[left]"
        style={{ ...playhead, top: y(current.balance) + "%" }}
      />
    </div>
  );
}
