"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ClipboardCheck,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Camera,
  FolderPlus,
  FileUp,
  Wallet,
  X,
} from "lucide-react";
import { Button, InlineButton } from "@/shell/components/ui/button";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import { StudioTrial } from "./try-daykeel";
import type { runTrial } from "@/lib/studio-trial";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shell/components/ui/alert";
import { Empty, EmptyDescription } from "@/shell/components/ui/empty";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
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
import type { ChartStyle } from "@/lib/dashboard-catalog";
import { TodayBoard, widgets } from "./dashboard";
import { WhatIf } from "./what-if";
import { ToolLinks, type TodayTool } from "./today-tools";
import { scorecardSummary } from "@/lib/scorecard";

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
  newWorkspace,
  welcome,
  dismissWelcome,
  keepTrial,
  openPlan,
  openCalendar,
  openScorecard,
  openTool,
}: {
  ask: (question: string) => void;
  newWorkspace: () => void;
  welcome: boolean;
  dismissWelcome: () => void;
  keepTrial?: (answer: ReturnType<typeof runTrial>) => void;
  openPlan: () => void;
  openCalendar?: () => void;
  openScorecard: () => void;
  openTool: (id: TodayTool) => void;
}) {
  const { book, l, p, f, baseline, t, show, notify, accountName, manage } =
    useWork();
  const [styles, setStyles] = useState<Partial<Record<Dataset, ChartStyle>>>(
    {},
  );
  const [showAll, setShowAll] = useState(false);
  const [trying, setTrying] = useState(false);
  const [chosen, choose] = useState<NextStep>();
  const scores = scorecardSummary(book[book.current]);
  const scorecard = (
    <Button
      variant="ghost"
      size="multiline"
      className="min-h-12 w-full justify-start gap-3 px-1 text-left"
      onClick={openScorecard}
    >
      <ClipboardCheck className="size-4.5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span>Decision scorecard</span>
        <span className="text-xs font-normal text-muted-foreground">
          {scores.due
            ? scores.due + " due for review"
            : scores.nextReview
              ? "Next review " +
                dateLabel(dayNumber(scores.nextReview.date), true)
              : scores.reviewed
                ? scores.met + " of " + scores.reviewed + " goals met"
                : "Track a decision and review its outcome"}
        </span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Button>
  );
  const personal = l.space === "Personal";
  const custom = book.activeWorkspace;
  const empty =
    !!custom &&
    l.transactions.length === 0 &&
    !p.price &&
    !p.basket?.length &&
    !p.personal?.planning;
  const intro = welcome && l.space === "Studio" && l.revision === 0;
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
      <div className="@container space-y-4 @xl:space-y-5" data-today="">
        <Card title="Today">
          <p className="text-sm text-muted-foreground">
            Add a rate for {f.blocked.label} ({f.blocked.currency}) to see your
            day-by-day balance.
          </p>
          <Button
            className="mt-3"
            onClick={personal ? () => manage("list") : openPlan}
          >
            {personal ? "Review transactions" : "Open the plan"}
          </Button>
        </Card>
        <ToolLinks open={openTool} />
        {scorecard}
      </div>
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
  const onboarding = empty && !short;
  const coming = series.filter(
    (point) => point.day > now && point.day <= now + ahead && point.delta,
  );
  const kind = (point: Posting) =>
    point.id.startsWith("basket:")
      ? "Basket purchase"
      : point.transaction
        ? (personalKinds[point.transaction.kind] ?? "Entry")
        : (sampleKinds[point.id] ?? "Entry");
  const program = todayProgram(
    (dataset) => counts.get(dataset) ?? 0,
    short,
    personal && !l.categoryRules?.length,
    styles,
  );

  return (
    <div className="@container space-y-4 @xl:space-y-5" data-today="">
      {intro && (
        <Card
          title="Studio sample"
          badge={<Camera className="size-4 text-muted-foreground" />}
          className="[&_[data-slot=card-content]]:mt-2"
          actions={
            <Button
              size="icon"
              variant="ghost"
              aria-label="Dismiss sample"
              onClick={dismissWelcome}
            >
              <X />
            </Button>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="max-w-md text-balance text-xl leading-tight font-semibold tracking-tight @xl:text-2xl">
              I’ll end March with $3,000. Could I still miss rent?
            </h2>
            <div className="flex w-full flex-wrap gap-2 @lg:w-auto max-md:[&_button]:min-h-11 @max-[25rem]:[&_button]:w-full">
              <Button onClick={() => setTrying(true)}>
                Try the late invoice <ArrowRight />
              </Button>
              <Button variant="outline" onClick={newWorkspace}>
                <FolderPlus /> New workspace
              </Button>
            </div>
          </div>
        </Card>
      )}
      {trying && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setTrying(false);
          }}
        >
          <DialogPopup className="max-w-2xl">
            <div className="flex items-center gap-2 px-5 py-4 pe-14">
              <Camera className="size-4 text-muted-foreground" />
              <DialogTitle className="text-sm font-medium">
                Studio sample · March 2027
              </DialogTitle>
              <DialogDescription className="sr-only">
                Explore a fictional late invoice without changing your plan.
              </DialogDescription>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6">
              <StudioTrial onKeep={keepTrial} />
            </div>
          </DialogPopup>
        </Dialog>
      )}
      <header className="space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
            <span className="text-2xl font-semibold tracking-tight text-foreground max-md:sr-only @xl:text-[28px]">
              Today
            </span>{" "}
            <time
              dateTime={iso}
              className="max-md:text-base max-md:font-medium max-md:text-foreground"
            >
              {heading}
            </time>
          </h1>
          <Button
            size="sm"
            variant="outline"
            className="max-md:hidden"
            onClick={openPlan}
          >
            Open the plan <ArrowRight />
          </Button>
        </div>
        <div className="grid items-center gap-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] @xl:gap-6">
          <div className="min-w-0">
            <p className="flex gap-1 text-sm text-muted-foreground">
              <span className="shrink-0">Cash today ·</span>{" "}
              <span className="truncate">
                {custom && (
                  <span className="max-md:hidden">{custom.name} · </span>
                )}
                {personal ? accountName : l.space}
              </span>{" "}
              <span className="shrink-0">· {l.accountCurrency}</span>
            </p>
            <p
              className="mt-1 text-[clamp(2rem,10cqi,3rem)] leading-[1.08] font-semibold tracking-[-0.035em] tabular-nums wrap-anywhere"
              data-today-cash=""
            >
              <AnimatedAmount text={money(cash)} />
            </p>
          </div>
          <Alert
            role="status"
            data-today-status={short ? "short" : "holds"}
            controlAlignment="first-line"
          >
            {onboarding ? (
              <Wallet />
            ) : short ? (
              <ShieldAlert className="bad" />
            ) : (
              <ShieldCheck className="good" />
            )}
            <AlertTitle className="text-[15px]">
              {onboarding
                ? "Add your first transaction"
                : short
                  ? "You run short on " + when(breach!.day) + "."
                  : "Your " + money(l.reserve) + " reserve holds."}
            </AlertTitle>
            <AlertDescription className="gap-1 tabular-nums wrap-anywhere">
              {onboarding ? (
                <p>
                  Start with a bill, income or a bank export.
                  {l.reserve > 0n &&
                    " Your reserve is " + money(l.reserve) + "."}
                </p>
              ) : (
                <p>
                  Lowest{" "}
                  <InlineButton
                    tone="muted"
                    className="underline decoration-dotted underline-offset-4 [--inline-button-white-space:normal]"
                    onClick={() => show(low.day)}
                  >
                    {money(low.balance)} on {when(low.day)}
                  </InlineButton>
                  {short
                    ? ", " +
                      money(l.reserve - low.balance) +
                      " below your " +
                      money(l.reserve) +
                      " reserve."
                    : "."}
                </p>
              )}
              {!empty && short && (steps.length > 0 || dials.length > 0) && (
                <InlineButton
                  touchTarget="padded"
                  className="self-start"
                  onClick={() => document.getElementById("today-fix")?.focus()}
                >
                  See fixes <ArrowRight className="size-4" />
                </InlineButton>
              )}
            </AlertDescription>
          </Alert>
        </div>
        {empty && (
          <div className="flex flex-wrap gap-2 max-md:[&_button]:min-h-11">
            <Button onClick={() => manage("add")}>
              <Plus /> Add transaction
            </Button>
            <Button variant="outline" onClick={() => manage("import")}>
              <FileUp /> Import CSV
            </Button>
          </div>
        )}
      </header>

      <div>
        <ToolLinks open={openTool} />
        {scorecard}
      </div>

      <div className="grid min-w-0 items-start gap-6 @min-[47rem]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="contents @min-[47rem]:block @min-[47rem]:min-w-0 @min-[47rem]:space-y-6 @min-[47rem]:col-start-2 @min-[47rem]:row-start-1">
          <section aria-labelledby="today-next" className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2
                id="today-next"
                className="flex items-center gap-2 text-base font-semibold tracking-tight"
              >
                <CalendarClock className="size-4 text-muted-foreground" />
                Next {ahead} days
              </h2>
              {openCalendar && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Open the calendar"
                  className="min-h-10 gap-1 px-1"
                  onClick={openCalendar}
                >
                  Calendar <ArrowRight className="size-4" />
                </Button>
              )}
            </div>
            {coming.length ? (
              <ul className="divide-y divide-border/60" data-today-upcoming="">
                {coming.slice(0, showAll ? undefined : 6).map((point) => {
                  const income = point.delta > 0n;
                  return (
                    <li key={point.id + ":" + point.day}>
                      <Button
                        variant="ghost"
                        size="multiline"
                        onClick={() => show(point.day)}
                        className="w-full justify-start gap-2.5 px-1 py-3 text-start font-normal sm:px-1"
                      >
                        <span
                          className={
                            "grid size-7 shrink-0 place-items-center " +
                            (income ? "good" : "text-muted-foreground")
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
                            {when(point.day)} · {kind(point)}
                          </span>
                        </span>
                        <span
                          className={
                            "max-w-[45%] text-right text-sm font-semibold wrap-anywhere tabular-nums " +
                            (income
                              ? "good"
                              : point.balance < l.reserve
                                ? "bad"
                                : "")
                          }
                        >
                          {income ? "+" : "−"}
                          {money(point.delta < 0n ? -point.delta : point.delta)}
                          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                            Bal. {money(point.balance)}
                          </span>
                        </span>
                      </Button>
                    </li>
                  );
                })}
                {coming.length > 6 && (
                  <li className="text-sm text-muted-foreground">
                    <Button
                      variant="ghost"
                      size="sm-touch"
                      aria-expanded={showAll}
                      onClick={() => setShowAll(!showAll)}
                    >
                      {showAll
                        ? "Show fewer"
                        : "Show " + (coming.length - 6) + " more"}
                    </Button>
                  </li>
                )}
              </ul>
            ) : (
              <Empty size="compact" className="min-h-20 p-3 md:p-4">
                <EmptyDescription>
                  Nothing is planned in the next {ahead} days.
                </EmptyDescription>
              </Empty>
            )}
            {personal && !empty && (
              <Button
                variant="outline"
                className="mt-2 min-h-11 w-full"
                onClick={() => manage("add")}
              >
                <Plus /> Add transaction
              </Button>
            )}
          </section>

          {(steps.length > 0 || dials.length > 0) && (
            <section aria-labelledby="today-fix" className="space-y-3">
              <h2
                id="today-fix"
                tabIndex={-1}
                className="scroll-mt-4 text-base font-semibold tracking-tight focus:outline-none"
              >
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
              className="flex items-center gap-2 text-base font-semibold tracking-tight"
            >
              <MessageSquare className="size-4 text-muted-foreground" />
              Ask Daykeel
            </h2>
            <SettingsGroup
              role="group"
              aria-label="Questions to ask"
              variant="plain"
            >
              {asks.map(([label, question]) => (
                <Button
                  key={label}
                  size="sm"
                  variant="ghost"
                  className="min-h-11 w-full justify-between px-0 text-sm font-normal"
                  title={question}
                  onClick={() => ask(question)}
                >
                  {label}{" "}
                  <ArrowUpRight className="size-4 text-muted-foreground" />
                </Button>
              ))}
            </SettingsGroup>
            {!intro && (
              <Button
                variant="outline"
                size="sm-touch"
                onClick={() => setTrying(true)}
              >
                <Camera /> Try the late invoice
              </Button>
            )}
          </section>
        </div>
        <section
          aria-label="Your plan at a glance"
          className="@container min-w-0 row-start-2 @min-[47rem]:col-start-1 @min-[47rem]:row-start-1"
        >
          <div data-today-board="">
            <TodayBoard.Provider
              value={{
                program,
                choose: (dataset, kind) =>
                  setStyles((current) => ({ ...current, [dataset]: kind })),
              }}
            >
              <Renderer
                library={library}
                response={program}
                isStreaming={false}
              />
            </TodayBoard.Provider>
          </div>
        </section>
      </div>
    </div>
  );
}
