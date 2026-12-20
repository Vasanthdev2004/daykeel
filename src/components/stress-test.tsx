"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowRight, RotateCcw, ShieldCheck } from "lucide-react";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { cn } from "@/shell/lib/utils";
import { formatAmount } from "../lib/currencies";
import { spaces } from "../lib/ledger";
import {
  purchaseProposal,
  stressTest,
  type StressGrid,
} from "../lib/stress-test";
import { dateLabel, dayNumber } from "../lib/transactions";
import { AgentProposal } from "./agent-proposal";
import { useWork } from "./context";

const short = (iso: string) => dateLabel(dayNumber(iso));
const month = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const holds = "bg-[var(--mint)]";
const below =
  "bg-[var(--red)] [background-image:repeating-linear-gradient(-45deg,transparent_0_3px,var(--background)_3px_4px)]";

function summary(buy: string, due: string, safeThrough: number, max: number) {
  if (safeThrough < 0)
    return `Buying on ${buy} breaks your reserve even if the payment arrives on ${due}.`;
  if (!max)
    return `Buying on ${buy} keeps your reserve if the payment arrives on ${due}. No later payment date is available.`;
  if (!safeThrough)
    return `Buy on ${buy} and the payment must arrive by ${due} to keep your reserve.`;
  const delay = safeThrough + (safeThrough === 1 ? " day" : " days");
  return (
    <>
      Buy on {buy} and the payment due {due} can arrive up to{" "}
      <strong className="text-foreground">{delay} late</strong>.
    </>
  );
}

export function StressTest() {
  const { l, p, t } = useWork();
  const grid = useMemo(() => stressTest(l, p), [l, p]);
  if ("issue" in grid)
    return (
      <Card title="Before you test a delay" data-stress-test="">
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {grid.issue}
        </p>
      </Card>
    );
  return (
    <Explorer
      key={[
        l.space,
        l.accountId,
        t.id,
        grid.rows[0].purchase,
        grid.payments[0],
        grid.rows.length,
      ].join(":")}
      grid={grid}
    />
  );
}

function Explorer({ grid }: { grid: StressGrid }) {
  const { l, p, notify } = useWork();
  const { rows, payments, protectedIndex, advance } = grid;
  const last = payments.length - 1;
  const [chosen, choose] = useState({ r: 0, c: last });
  const [hover, preview] = useState<typeof chosen>();
  const [review, setReview] = useState<StressGrid["rows"][number]>();
  const board = useRef<HTMLDivElement>(null);
  const proposal = useRef<HTMLDivElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const reviewing = review === rows[chosen.r];
  const { r, c } = reviewing ? chosen : (hover ?? chosen);
  const row = rows[r];
  const point = row.points[c];
  const safe = point.gap === 0n;
  const personal = l.space === "Personal";
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const when = (day: number) =>
    personal ? dateLabel(day, true) : "Mar " + day;
  const purchase = dateLabel(dayNumber(row.purchase), personal);
  const due = dateLabel(dayNumber(payments[0]), personal);
  const windowLabel =
    payments[0].slice(0, 7) === payments[last].slice(0, 7)
      ? month.format(Date.parse(payments[0]))
      : dateLabel(dayNumber(payments[0]), true) +
        " – " +
        dateLabel(dayNumber(payments[last]), true);
  const protect = protectedIndex > 0 && chosen.r !== protectedIndex;
  const canReview = chosen.r > 0 && rows[chosen.r].safeThrough >= chosen.c;
  // A pointer can cross all 195 cells. Format the accessible names once.
  const labels = useMemo(() => {
    const dates = payments.map(short);
    return rows.map(({ purchase, points }) => {
      const buy = short(purchase);
      return points.map(
        ({ gap }, j) =>
          `Buy ${buy}, paid ${dates[j]}, ${gap ? formatAmount(gap, l.accountCurrency) + " below reserve" : "reserve holds"}`,
      );
    });
  }, [rows, payments, l.accountCurrency]);

  useEffect(() => {
    if (!reviewing) return;
    proposal.current?.focus({ preventScroll: true });
    proposal.current?.scrollIntoView({ block: "nearest" });
  }, [reviewing]);

  function select(r: number, c: number, focus = false) {
    preview(undefined);
    setReview(undefined);
    choose({ r, c });
    if (focus)
      board.current
        ?.querySelectorAll<HTMLButtonElement>("[data-stress-cell]")
        [r * payments.length + c]?.focus();
  }

  const columns = {
    gridTemplateColumns: `var(--axis) repeat(${payments.length}, minmax(0, 1fr))`,
  };
  return (
    <div data-stress-test="" className="space-y-2 sm:space-y-3">
      <header className="space-y-1">
        <h3 className="text-base font-semibold tracking-tight max-sm:[@media(max-height:825px)]:sr-only sm:text-xl">
          {l.space === "Studio"
            ? "How late can my client pay?"
            : "How late can this payment arrive?"}
        </h3>
        <p data-stress-summary="" className="text-sm text-muted-foreground">
          {summary(purchase, due, row.safeThrough, last)}
        </p>
        {advance && (
          <p className="text-xs text-muted-foreground">
            The {formatAmount(advance.amount, advance.currency)} advance stays
            on {when(advance.day)}. Only the remainder moves.
          </p>
        )}
      </header>
      <section className="rounded-2xl border border-border/80 bg-card/70 p-2 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-medium wrap-anywhere">{grid.payment}</span>
            <ArrowRight
              className="size-3.5 text-muted-foreground"
              aria-hidden
            />
            <span className="text-muted-foreground">{windowLabel}</span>
          </div>
          <div className="flex items-center gap-3 text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className={cn("size-3 rounded-[3px] opacity-70", holds)} />
              Reserve holds
            </span>
            <span className="flex items-center gap-1.5">
              <span className={cn("size-3 rounded-[3px] opacity-70", below)} />
              Below reserve
            </span>
          </div>
        </div>
        <div
          role="grid"
          aria-label="Purchase dates by payment date. Use arrow keys to test a combination."
          data-stress-grid=""
          ref={board}
          className="text-[11px] text-muted-foreground tabular-nums [--axis:2.875rem] sm:text-xs sm:[--axis:4.75rem]"
          onPointerLeave={() => preview(undefined)}
        >
          <div role="row" className="grid items-center pb-1" style={columns}>
            <span
              role="columnheader"
              className="flex items-center gap-0.5 ps-1 font-medium"
            >
              <span className="sm:hidden">Buy</span>
              <span className="max-sm:hidden">{spaces[l.space].item}</span>
              <ArrowDown className="size-3" aria-hidden />
            </span>
            {payments.map((iso, j) => (
              <span
                role="columnheader"
                key={iso}
                aria-label={short(iso)}
                className={cn(
                  "text-center",
                  j === c && "font-semibold text-foreground",
                )}
              >
                {Number(iso.slice(-2))}
              </span>
            ))}
          </div>
          {rows.map(({ purchase, points }, i) => (
            <div
              role="row"
              key={purchase}
              className="grid items-center"
              style={columns}
            >
              <span
                role="rowheader"
                className={cn(
                  "ps-1",
                  i === r && "font-semibold text-foreground",
                )}
              >
                {short(purchase)}
              </span>
              {points.map((cell, j) => {
                const selected = i === chosen.r && j === chosen.c;
                const shown = i === r && j === c;
                const shortfall = cell.gap > 0n;
                return (
                  <div
                    key={payments[j]}
                    role="gridcell"
                    aria-selected={selected}
                  >
                    <InlineButton
                      data-stress-cell={shortfall ? "short" : "holds"}
                      data-purchase={purchase}
                      data-payment={payments[j]}
                      aria-label={labels[i][j]}
                      tabIndex={selected ? 0 : -1}
                      className="relative block h-5 w-full rounded-[5px] p-px focus-visible:z-10 sm:h-[clamp(20px,2.45vh,26px)] sm:p-0.5"
                      onClick={() => select(i, j)}
                      onPointerMove={(e) => {
                        if (
                          e.pointerType === "mouse" &&
                          !reviewing &&
                          (hover?.r !== i || hover.c !== j)
                        )
                          preview({ r: i, c: j });
                      }}
                      onKeyDown={(e) => {
                        let nextRow = i,
                          nextCol = j;
                        switch (e.key) {
                          case "ArrowLeft":
                            nextCol--;
                            break;
                          case "ArrowRight":
                            nextCol++;
                            break;
                          case "ArrowUp":
                            nextRow--;
                            break;
                          case "ArrowDown":
                            nextRow++;
                            break;
                          case "Home":
                            nextCol = 0;
                            if (e.ctrlKey) nextRow = 0;
                            break;
                          case "End":
                            nextCol = last;
                            if (e.ctrlKey) nextRow = rows.length - 1;
                            break;
                          default:
                            return;
                        }
                        e.preventDefault();
                        select(
                          Math.max(0, Math.min(rows.length - 1, nextRow)),
                          Math.max(0, Math.min(last, nextCol)),
                          true,
                        );
                      }}
                    >
                      <span
                        className={cn(
                          "block size-full rounded-[3px] transition-opacity sm:rounded",
                          shortfall ? below : holds,
                          i === r
                            ? "opacity-65"
                            : j === c
                              ? "opacity-40"
                              : "opacity-25",
                        )}
                      />
                      {shown && (
                        <span className="absolute inset-px grid place-items-center rounded-[3px] ring-2 ring-foreground sm:inset-0.5 sm:rounded">
                          <span className="size-1.5 rounded-full bg-foreground ring-1 ring-background" />
                        </span>
                      )}
                    </InlineButton>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border/60 pt-2 text-sm">
          <div className="flex flex-wrap gap-2 sm:gap-4">
            {(["Buy", "Paid"] as const).map((label) => {
              const buy = label === "Buy";
              return (
                <div
                  key={label}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground max-sm:**:data-[slot=select-trigger]:h-11"
                >
                  {label}
                  <ChoiceSelect
                    compact
                    label={label}
                    items={(buy
                      ? rows.map((item) => item.purchase)
                      : payments
                    ).map((date, value) => ({ value, label: short(date) }))}
                    value={buy ? r : c}
                    onChange={(value) =>
                      select(buy ? value : r, buy ? c : value)
                    }
                  />
                </div>
              );
            })}
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Reset"
            onClick={() => select(0, last)}
          >
            <RotateCcw /> <span className="max-sm:hidden">Reset</span>
          </Button>
        </div>
        <div
          role="status"
          data-stress-result={safe ? "holds" : "short"}
          className="mt-2 grid grid-cols-2 gap-2 px-1 tabular-nums"
        >
          <div>
            <p
              className={cn(
                "text-lg font-semibold tracking-tight wrap-anywhere sm:text-xl",
                safe ? "good" : "bad",
              )}
            >
              {safe ? (
                "Reserve holds"
              ) : (
                <>
                  {money(point.gap)}{" "}
                  <span className="max-sm:hidden">below reserve</span>
                </>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {safe ? (
                money(l.reserve) + " protected"
              ) : (
                <>
                  <span className="sm:hidden">Below reserve · </span>
                  <span className="max-sm:hidden">First short on </span>
                  {when(point.firstBreach!)}
                </>
              )}
            </p>
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight wrap-anywhere sm:text-xl">
              {money(point.low)}
            </p>
            <p className="text-xs text-muted-foreground wrap-anywhere">
              Lowest balance · {when(point.lowDay)}
              <span className="max-sm:hidden"> · {point.cause}</span>
            </p>
          </div>
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-44 flex-1 text-xs text-muted-foreground max-sm:order-last">
          {p.locked
            ? "The purchase date is locked. Unlock it in the plan to test other dates."
            : protectedIndex < 0
              ? "No purchase date shown keeps the reserve for every payment date."
              : protectedIndex === 0
                ? "Your current purchase date covers every payment date shown."
                : "Earliest purchase that covers every delay shown is " +
                  short(rows[protectedIndex].purchase) +
                  "."}
        </p>
        {!reviewing && (
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:w-full">
            {protect && last > 0 && (
              <Button
                size="sm-touch"
                className="sm:h-9"
                data-stress-protect=""
                onClick={() => select(protectedIndex, last)}
              >
                <ShieldCheck /> Protect against a {last}-day delay
              </Button>
            )}
            {canReview && (
              <Button
                size="sm-touch"
                className="sm:h-9"
                variant={protect ? "outline" : "default"}
                ref={reviewButton}
                data-stress-review=""
                onClick={() => {
                  preview(undefined);
                  setReview(rows[chosen.r]);
                }}
              >
                Review {short(rows[chosen.r].purchase)}
              </Button>
            )}
          </div>
        )}
      </div>
      {reviewing && (
        <div ref={proposal} tabIndex={-1} className="space-y-2 outline-none">
          <p className="text-sm">
            Only the purchase moves. The payment stays on {due}.
          </p>
          <AgentProposal
            {...purchaseProposal(l, p, rows[chosen.r].purchase)}
            onDone={(note) => {
              setReview(undefined);
              notify(note);
              requestAnimationFrame(() => reviewButton.current?.focus());
            }}
          />
        </div>
      )}
    </div>
  );
}
