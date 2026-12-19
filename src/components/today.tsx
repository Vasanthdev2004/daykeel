"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { createLibrary, Renderer } from "@/lib/openui";
import { localDay } from "../lib/agent-actions";
import { nextSteps, whatIf, type NextStep } from "../lib/agent-answers";
import { questions } from "../lib/agent-queries";
import { formatAmount } from "../lib/currencies";
import { dashboardData, type Dataset } from "../lib/dashboard-data";
import { todayProgram } from "../lib/today";
import { balanceOn, type Posting } from "../lib/forecast";
import { dateLabel, dayNumber } from "../lib/transactions";
import { AgentProposal } from "./agent-proposal";
import { AnimatedAmount } from "./animated-amount";
import { useWork } from "./context";
import { widgets } from "./dashboard";
import { WhatIf } from "./what-if";

// The Today board is an OpenUI program like any decision layout, written on
// this device from what the ledger holds, and drawn by the same Renderer and
// component catalog. Without onAction or toolProvider the Renderer has
// nothing to call.
const library = createLibrary({ root: "Dashboard", components: widgets });

const all = { period: "all", status: "all" } as const;
const ahead = 30;
const sampleToday = "2027-03-01";
const asks = [
  ["When do I run lowest?", questions.cashflow],
  ["Where does my money go?", questions.spending],
  ["Which renewals are coming?", questions.subscriptions],
  ["How much can I spend?", questions.budget],
] as const;
const sampleKinds: Record<string, string> = {
  opening: "Opening balance",
  invoice: "Invoice",
  purchase: "Purchase",
  rent: "Bill",
  advance: "Advance",
  renewal: "Renewal",
};
const personalKinds: Record<string, string> = {
  income: "Income",
  expense: "Expense",
  bill: "Bill",
  invoice: "Invoice",
  subscription: "Renewal",
};

export function Today({
  ask,
  openPlan,
}: {
  ask: (question: string) => void;
  openPlan: () => void;
}) {
  const { book, l, p, f, baseline, t, show, notify, accountName } = useWork();
  const [chosen, choose] = useState<NextStep>();
  const personal = l.space === "Personal";
  const iso = personal ? localDay() : sampleToday;
  const now = personal ? dayNumber(iso) : 1;
  const money = (n: bigint) => formatAmount(n, l.accountCurrency);
  const when = (day: number) => (personal ? dateLabel(day) : "Mar " + day);
  const heading = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(iso + "T12:00:00"));

  const counts = useMemo(() => {
    const ctx = { book, l, p, f, baseline };
    const read = (dataset: Dataset) => {
      const data = dashboardData(ctx, dataset, all);
      return data.blocked ? 0 : data.rows.length;
    };
    return new Map<Dataset, number>(
      (["renewals", "categories", "merchants"] as const).map((d) => [
        d,
        read(d),
      ]),
    );
  }, [book, l, p, f, baseline]);
  const steps = useMemo(
    () => nextSteps(l, p, ["overview", "cashflow", "subscriptions", "income"]),
    [l, p],
  );
  const dials = useMemo(() => whatIf(l, p, ["cashflow", "income"]), [l, p]);

  if (f.blocked)
    return (
      <Card title="Today" data-today="">
        <p className="text-sm text-muted-foreground">
          Add a rate for {f.blocked.label} ({f.blocked.currency}) to see your
          day-by-day balance.
        </p>
      </Card>
    );

  const series = f.series;
  const last = series.at(-1)!;
  const cash = balanceOn(series, now);
  const later = series.filter((point) => point.day >= now);
  const low = (later.length ? later : [last]).reduce((a, b) =>
    a.balance <= b.balance ? a : b,
  );
  const breach = later.find((point) => point.balance < l.reserve);
  const short = !!breach;
  const coming = series.filter(
    (point) => point.day > now && point.day <= now + ahead && point.delta,
  );
  const kind = (point: Posting) =>
    point.transaction
      ? (personalKinds[point.transaction.kind] ?? "Entry")
      : (sampleKinds[point.id] ?? "Entry");
  const program = todayProgram(
    (dataset) => counts.get(dataset) ?? 0,
    short,
    personal && !l.categoryRules?.length,
  );

  return (
    <div className="space-y-6" data-today="">
      <header className="space-y-1">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Today</span> {heading}
          {" · "}
          {personal ? accountName : l.space} · {t.name}
        </p>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="text-xs text-muted-foreground">Cash today</p>
            <p
              className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl"
              data-today-cash=""
            >
              <AnimatedAmount text={money(cash)} />
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={openPlan}>
            Open the plan
          </Button>
        </div>
      </header>

      <div
        role="status"
        data-today-status={short ? "short" : "holds"}
        className="flex items-start gap-3 rounded-2xl border border-border/80 bg-card/70 p-4"
      >
        {short ? (
          <ShieldAlert className="bad mt-0.5 size-5 shrink-0" />
        ) : (
          <ShieldCheck className="good mt-0.5 size-5 shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-base font-medium">
            {short
              ? "You run short on " + when(breach!.day) + "."
              : "Your " + money(l.reserve) + " reserve holds."}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            Lowest {money(low.balance)} on{" "}
            <button
              type="button"
              className="underline decoration-dotted underline-offset-4 hover:text-foreground"
              onClick={() => show(low.day)}
            >
              {when(low.day)}
            </button>
            {short
              ? ", " +
                money(l.reserve - low.balance) +
                " below your " +
                money(l.reserve) +
                " reserve."
              : ". The plan ends at " + money(last.balance) + "."}
          </p>
        </div>
      </div>

      <section aria-labelledby="today-board" className="space-y-2">
        <h2 id="today-board" className="sr-only">
          Your plan at a glance
        </h2>
        <div data-today-board="">
          <Renderer library={library} response={program} isStreaming={false} />
        </div>
      </section>

      <section aria-labelledby="today-next" className="space-y-3">
        <h2
          id="today-next"
          className="flex items-center gap-2 text-sm font-medium"
        >
          <CalendarClock className="size-4 text-muted-foreground" />
          Next {ahead} days
        </h2>
        {coming.length ? (
          <ul
            className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/80 bg-card/70"
            data-today-upcoming=""
          >
            {coming.slice(0, 6).map((point) => {
              const income = point.delta > 0n;
              return (
                <li key={point.id + ":" + point.day}>
                  <button
                    type="button"
                    onClick={() => show(point.day)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none"
                  >
                    <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">
                      {when(point.day)}
                    </span>
                    <span
                      className={
                        "grid size-7 shrink-0 place-items-center rounded-full " +
                        (income ? "good bg-[color-mix(in_srgb,var(--mint)_16%,transparent)]" : "bg-muted text-foreground")
                      }
                      aria-hidden
                    >
                      {income ? (
                        <ArrowDownLeft className="size-3.5" />
                      ) : (
                        <ArrowUpRight className="size-3.5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {point.label}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {kind(point)} · balance after {money(point.balance)}
                      </span>
                    </span>
                    <span
                      className={
                        "text-sm font-medium tabular-nums " +
                        (income
                          ? "good"
                          : point.balance < l.reserve
                            ? "bad"
                            : "")
                      }
                    >
                      {income ? "+" : "−"}
                      {money(point.delta < 0n ? -point.delta : point.delta)}
                    </span>
                  </button>
                </li>
              );
            })}
            {coming.length > 6 && (
              <li className="px-4 py-2.5 text-xs text-muted-foreground">
                and {coming.length - 6} more in the plan
              </li>
            )}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border/80 p-4 text-sm text-muted-foreground">
            Nothing is planned in the next {ahead} days.
          </p>
        )}
      </section>

      {(steps.length > 0 || dials.length > 0) && (
        <section aria-labelledby="today-fix" className="space-y-3">
          <h2 id="today-fix" className="text-sm font-medium">
            {short ? "Fix the shortfall" : "Test your plan"}
          </h2>
          {steps.length > 0 && (
            <div
              role="group"
              aria-label="Suggested changes"
              data-today-steps=""
              className="flex flex-wrap gap-2"
            >
              {steps.map((step) => (
                <Button
                  key={step.id}
                  size="sm"
                  variant={chosen?.id === step.id ? "secondary" : "outline"}
                  aria-pressed={chosen?.id === step.id}
                  onClick={() => choose(step)}
                >
                  {step.label}
                </Button>
              ))}
            </div>
          )}
          {chosen && (
            <AgentProposal
              key={chosen.id + ":" + chosen.question}
              action={chosen.action}
              question={chosen.question}
              test={chosen.test ? { name: chosen.label } : undefined}
              onDone={(note) => {
                choose(undefined);
                if (note) notify(note);
              }}
            />
          )}
          {dials.length > 0 && (
            <WhatIf
              key={t.id + ":" + p.baseRevision}
              dials={dials}
              onReview={choose}
            />
          )}
        </section>
      )}

      <section aria-labelledby="today-ask" className="space-y-3">
        <h2
          id="today-ask"
          className="flex items-center gap-2 text-sm font-medium"
        >
          <MessageSquare className="size-4 text-muted-foreground" />
          Ask Daykeel
        </h2>
        <div
          role="group"
          aria-label="Questions to ask"
          className="flex flex-wrap gap-2"
        >
          {asks.map(([label, question]) => (
            <Button
              key={label}
              size="sm"
              variant="outline"
              title={question}
              onClick={() => ask(question)}
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
