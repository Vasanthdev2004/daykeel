"use client";

import {
  useRef,
  useState,
  useLayoutEffect,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  CalendarRange,
  CalendarSearch,
  ChartNoAxesCombined,
  Check,
  CircleX,
  Database,
  Globe2,
  LockKeyhole,
  MessagesSquare,
  PanelsTopLeft,
  PencilLine,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Card } from "@/shell/components/ui/card";
import { Label } from "@/shell/components/ui/label";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import { Switch } from "@/shell/components/ui/switch";
import { TimelineUserMessageRow } from "@/shell/components/chat/TimelineUserMessageRow";
import { Kpis } from "@/visuals/charts/Kpis";
import { rerunTools, sharePreview, type AgentTurn } from "@/lib/agent";
import {
  answerCharts,
  nextSteps,
  whatIf,
  type AnswerChart,
  type NextStep,
} from "@/lib/agent-answers";
import {
  queryFinance,
  questions,
  type FactTarget,
  type FinanceAnswer,
} from "@/lib/agent-queries";
import type { AgentReviewRequest } from "@/lib/agent-reviews";
import { chartOptions, keys } from "@/lib/dashboard-catalog";
import { dashboardData, type Dataset } from "@/lib/dashboard-data";
import type { Scenario } from "@/lib/scenarios";
import {
  fetchRates,
  type RateQuote,
  type RateRequest,
} from "@/lib/rates-client";
import { AgentProposal } from "./agent-proposal";
import { WhatIf } from "./what-if";
import { DataView } from "./dashboard";
import { useWork } from "./context";
import type { useFinanceChat } from "./use-finance-chat";

const roles = {
  overview: "Finance assistant",
  budget: "Budget planner",
  cashflow: "Cash flow analyst",
  payments: "Payments",
  income: "Income",
  spending: "Spending analyst",
  subscriptions: "Subscriptions",
  goals: "Savings planner",
  audit: "Ledger review",
  accounts: "Accounts",
};

// A conversation reply ends with things to check. Each sends a fixed
// question, so no ledger text leaves the device.
const starters = [
  ["Lowest point", questions.cashflow],
  ["Where money goes", questions.spending],
  ["Renewals", questions.subscriptions],
  ["Room to spend", questions.budget],
] as const;

// What an answer shows. Row links are left out, so an answer saved before
// rows had links still counts as current when its figures match.
const shown = (results: FinanceAnswer[]) =>
  JSON.stringify(results, (key, value) =>
    key === "target" ? undefined : value,
  );

// Rows that name a day or a recorded transaction open it. A saved target is
// checked against the current ledger, so a deleted row stays plain text.
function Findings({
  answer,
  open,
}: {
  answer: FinanceAnswer;
  open: (target: FactTarget) => (() => void) | undefined;
}) {
  return (
    <Card
      title={answer.title}
      className="p-4 sm:p-4 [&_[data-slot=card-content]]:mt-2 [&_h3]:whitespace-normal [&_h3]:wrap-anywhere"
    >
      <p className="leading-relaxed wrap-anywhere">{answer.summary}</p>
      {!!answer.facts.length && (
        <ul className="mt-3 divide-y divide-border/50 border-t border-border/50 tabular-nums">
          {answer.facts.map((f, i) => {
            const go = f.target && open(f.target);
            const day = f.target?.kind === "day";
            const row: ReactNode = (
              <>
                <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                  {go && (
                    <span className="sr-only">
                      {day ? "Show the day for " : "Edit "}
                    </span>
                  )}
                  {f.label}
                  {go &&
                    (day ? (
                      <CalendarSearch className="ms-1.5 inline size-3.5 align-[-2px] text-muted-foreground group-hover:text-foreground" />
                    ) : (
                      <PencilLine className="ms-1.5 inline size-3.5 align-[-2px] text-muted-foreground group-hover:text-foreground" />
                    ))}
                  {f.detail && <small>{f.detail}</small>}
                </span>
                <span className="max-w-[50%] text-right font-medium wrap-anywhere">
                  {f.value}
                </span>
              </>
            );
            return (
              <li key={i} className="py-0.5">
                {go ? (
                  <Button
                    size="multiline"
                    variant="ghost"
                    data-fact-target={f.target!.kind}
                    title={day ? "Show this day" : "Edit this transaction"}
                    onClick={go}
                    className="group -mx-2 min-h-11 w-[calc(100%+1rem)] gap-3 px-2 py-2 text-left text-sm font-normal sm:min-h-11"
                  >
                    {row}
                  </Button>
                ) : (
                  <div className="flex items-center justify-between gap-3 py-2">
                    {row}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Quote({ request }: { request: RateRequest }) {
  const [result, set] = useState<RateQuote | string>();
  const ref = useRef<AbortController | null>(null);
  useEffect(() => () => ref.current?.abort(), []);
  async function check() {
    if (ref.current) return;
    const controller = new AbortController();
    ref.current = controller;
    set("Checking reference rate…");
    try {
      const [quote] = await fetchRates([request], controller.signal);
      if (!controller.signal.aborted)
        set(
          quote ?? "No reference quote was available for this pair and date.",
        );
    } catch {
      if (!controller.signal.aborted)
        set("Couldn’t load this rate. Try again later.");
    } finally {
      ref.current = null;
    }
  }
  return (
    <Card
      title={request.base + " → " + request.quote + " · " + request.date}
      badge="Research"
    >
      <p className="text-xs text-muted-foreground">
        Check Frankfurter using only this currency pair and date. This won’t
        change any ledger rates.
      </p>
      {result && (
        <p role="status" className="mt-3 tabular-nums">
          {typeof result === "string"
            ? result
            : "1 " +
              result.base +
              " = " +
              result.rate +
              " " +
              result.quote +
              " · " +
              result.source +
              " · observed " +
              result.observed}
        </p>
      )}
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={check}
        disabled={result === "Checking reference rate…"}
      >
        <Globe2 />
        Look up rate
      </Button>
    </Card>
  );
}

function LiveChart({ chart }: { chart: AnswerChart }) {
  const [kind, set] = useState(chart.kind);
  return <DataView dataset={chart.dataset} kind={kind} onKind={set} />;
}

// The latest answer shows live charts. Earlier answers render theirs on demand.
function Charts({ charts, open }: { charts: AnswerChart[]; open: boolean }) {
  const [shown, show] = useState(false);
  if (!charts.length) return null;
  if (!shown && !open)
    return (
      <Button
        size="xs"
        variant="outline"
        className="mb-3"
        onClick={() => show(true)}
      >
        <ChartNoAxesCombined />
        {charts.length > 1 ? "Show charts" : "Show chart"}
      </Button>
    );
  return (
    <div className="@container my-3 space-y-1.5" data-answer-charts="">
      <small>Live {charts.length > 1 ? "charts" : "chart"} · full plan</small>
      <div
        className={
          charts.length > 1
            ? "grid gap-3 @min-[38rem]:grid-cols-2"
            : "grid gap-3"
        }
      >
        {charts.map((chart) => (
          <LiveChart key={chart.dataset} chart={chart} />
        ))}
      </div>
    </div>
  );
}

function Explain({
  item,
  model,
  send,
}: {
  item: AgentTurn;
  model: string;
  send: (excerpt: string) => void;
}) {
  const [open, toggle] = useState(false);
  const [details, include] = useState(false);
  const excerpt = sharePreview(item.results, details);
  return (
    <>
      <Button size="sm-touch" variant="ghost" onClick={() => toggle(true)}>
        <MessagesSquare /> Explain results
      </Button>
      <Dialog open={open} onOpenChange={toggle}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Share once with {model}</DialogTitle>
            <DialogDescription>
              Only this question and the excerpt below go to the model for
              interpretation. Check for names, dates and balances before
              sending.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto px-5 pb-5">
            <p className="text-sm wrap-anywhere">{item.question}</p>
            <Label className="flex w-full justify-between gap-3 text-sm font-normal">
              Include detailed rows
              <Switch
                aria-label="Include detailed rows"
                checked={details}
                onCheckedChange={include}
              />
            </Label>
            <div
              data-share-preview=""
              className="max-h-[35dvh] overflow-y-auto rounded-xl border bg-card px-3 py-2.5 text-[13px] whitespace-pre-wrap wrap-anywhere tabular-nums"
            >
              {excerpt}
            </div>
            {excerpt.length > 5000 && (
              <p className="text-xs text-warning-foreground">
                Choose fewer details to share.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                size="sm-touch"
                onClick={() => toggle(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm-touch"
                disabled={excerpt.length > 5000}
                onClick={() => {
                  toggle(false);
                  send(excerpt);
                }}
              >
                Send excerpt
              </Button>
            </div>
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export function FinanceChat({
  chat,
  paired,
  model,
  review,
  explain,
  openPlan,
  ask: send,
  tryCopy,
}: {
  chat: ReturnType<typeof useFinanceChat>;
  paired: boolean;
  model: string;
  review: (request?: AgentReviewRequest) => void;
  explain: (excerpt: string) => void;
  openPlan: (question: string) => void;
  ask: (question: string) => void;
  tryCopy: (patch: Partial<Scenario>, name: string) => void;
}) {
  const { l, book, p, f, baseline, accountName, editQuestion, manage, show } =
    useWork();
  const { turns, draft, current, latest } = chat;
  // What each chart would draw now, so an empty or single-item chart can
  // give way to a more useful one.
  const drawn = turns.some((item) => item.plan.tools.length || item.plan.chart);
  const counts = useMemo(() => {
    const ctx = { book, l, p, f, baseline };
    const all = { period: "all", status: "all" } as const;
    return drawn
      ? new Map(
          keys(chartOptions).map((dataset) => {
            const data = dashboardData(ctx, dataset, all);
            return [dataset, data.blocked ? 0 : data.rows.length];
          }),
        )
      : new Map<Dataset, number>();
  }, [drawn, book, l, p, f, baseline]);
  const rows = (dataset: Dataset) => counts.get(dataset) ?? 0;
  // Charts always draw the current plan. An answer whose local reads now
  // give different results says so and can be updated without a model call.
  const stale = useMemo(
    () =>
      new Set(
        turns
          .filter(
            (item) =>
              item.results.length &&
              shown(rerunTools(book, p, item)) !== shown(item.results),
          )
          .map((item) => item.id),
      ),
    [book, p, turns],
  );
  const [confirm, ask] = useState(false);
  const [access, permissions] = useState(false);
  const [chosen, choose] = useState<{ turn: string; step: NextStep }>();
  // Next steps follow from the latest answer and are rechecked on approval.
  const steps = useMemo(
    () =>
      latest?.results.length && !latest.plan.action && !latest.extraSpendDate
        ? nextSteps(l, p, latest.plan.tools)
        : [],
    [l, p, latest],
  );
  // Dials under the latest answer: each position is computed here, like a
  // next step, and opens the same proposal.
  const dials = useMemo(
    () =>
      latest?.results.length && !latest.plan.action && !latest.extraSpendDate
        ? whatIf(l, p, latest.plan.tools)
        : [],
    [l, p, latest],
  );
  const open = (target: FactTarget) => {
    if (target.kind === "day") return () => show(target.day);
    if (
      l.space === "Personal" &&
      l.transactions.some((row) => row.id === target.id)
    )
      return () => manage(target.id);
  };
  const anchor = useRef<HTMLDivElement>(null);
  const analysis = !!draft?.analysis;
  const asking = !!draft && !analysis;
  useLayoutEffect(() => {
    const container = anchor.current?.closest("[data-work-scroll]");
    const node = container?.querySelector("[data-latest-turn]");
    if (container && node)
      container.scrollTop +=
        node.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        58;
  }, [latest?.id, asking, analysis, latest?.analysis, latest?.outcome]);
  const start = !turns.length && !asking;
  const snapshot = start
    ? queryFinance(l, p, "overview", undefined, book)
    : undefined;
  const empty = l.space === "Personal" && !l.transactions.length;
  return (
    <div ref={anchor} className="min-w-0" data-finance-chat="">
      <div className="sticky top-0 z-10 -mt-2 mb-3 flex items-center justify-between gap-2 border-b border-border/60 bg-background py-1.5">
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
          <MessagesSquare className="size-4 shrink-0 max-[355px]:hidden" />
          <span className="truncate">
            {l.space === "Personal" ? accountName : l.space + " sample"}
            <span className="max-md:hidden"> · Ask Daykeel</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10">
          <ActionButton
            aria-label="Sharing permissions"
            hint={chat.auto ? "Sharing totals" : "Sharing permissions"}
            disabled={!!draft}
            onClick={() => permissions(true)}
          >
            {chat.auto ? <Database className="good" /> : <LockKeyhole />}
          </ActionButton>
          <Button
            size="sm"
            variant="outline"
            className="text-sm"
            onClick={() => review()}
            disabled={!!draft}
          >
            <CalendarClock /> Reviews
          </Button>
          {turns.length > 0 && (
            <ActionButton
              aria-label="Clear conversation"
              disabled={!!draft}
              onClick={() => ask(true)}
            >
              <Trash2 />
            </ActionButton>
          )}
        </div>
      </div>
      {snapshot && (
        <div className="pt-2 sm:pt-7">
          <h1 className="text-[24px] leading-tight font-medium tracking-tight sm:text-[28px]">
            What’s on your mind?
          </h1>
          <p className="mt-2 max-w-[72ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
            Check a payment, explore spending or preview a change before you
            approve it.
          </p>
          <Card
            className="mt-5 [&_[data-slot=card-content]]:mt-2"
            title={empty ? "Start your ledger" : "Your current plan"}
          >
            <p className="mb-4 text-sm leading-relaxed text-muted-foreground wrap-anywhere">
              {snapshot.summary}
            </p>
            {empty ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm-touch"
                  variant="outline"
                  onClick={() => manage("import")}
                >
                  Import CSV
                </Button>
                <Button size="sm-touch" onClick={() => manage("add")}>
                  Add transaction
                </Button>
              </div>
            ) : (
              <Kpis
                className="gap-y-1 [&>div]:row-span-2 [&>div]:grid [&>div]:grid-rows-subgrid @max-[275px]/kpis:[&>:first-child]:mb-2 [&_dd]:flex [&_dd]:items-center [&_dd]:text-lg [&_dd]:font-semibold [&_dd]:tracking-tight"
                items={snapshot.facts
                  .slice(0, 3)
                  .map(({ label, value, target }) => {
                    const name =
                      label === "Projected closing balance"
                        ? "Projected close"
                        : label;
                    const go = target && open(target);
                    return {
                      label: name,
                      value: go ? (
                        <InlineButton
                          touchTarget="padded"
                          data-fact-target={target.kind}
                          title="Show this day"
                          onClick={go}
                          className="max-w-full font-semibold wrap-anywhere underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 [--inline-button-white-space:normal] hover:decoration-solid pointer-coarse:-mx-1.5"
                        >
                          <span className="sr-only">
                            Show the day for {name}{" "}
                          </span>
                          {value}
                        </InlineButton>
                      ) : (
                        value
                      ),
                    };
                  })}
              />
            )}
          </Card>
          <div className="mt-4 flex max-w-[72ch] items-start gap-2 text-[13px] leading-relaxed text-muted-foreground">
            <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
            <p>
              Your provider gets your question and up to six recent questions
              and replies.{" "}
              {chat.auto
                ? "Automatic explanations share cash flow totals and dates."
                : "Calculations, charts and links stay here unless you choose to share them."}{" "}
              {paired
                ? "This conversation is temporary on this phone."
                : "Conversation history is saved on this device."}
            </p>
          </div>
        </div>
      )}
      <div className="space-y-8">
        {turns.map((item, index) => {
          const last = item.id === latest?.id;
          const { plan } = item;
          const live = last && !draft;
          const found = item.results.length > 0;
          const findings = item.results.map((answer, i) => (
            <Findings key={i} answer={answer} open={open} />
          ));
          const narrow =
            !!plan.month && found && item.results.every((r) => !r.facts.length);
          const step = live && current && chosen?.turn === item.id && chosen;
          return (
            <div
              key={item.id}
              data-agent-turn=""
              data-latest-turn={live && !item.analysis ? "" : undefined}
            >
              <TimelineUserMessageRow
                question={item.question}
                onEdit={editQuestion}
              />
              <div className="mt-5 mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Database className="size-3.5" />
                {plan.tools[0] ? roles[plan.tools[0]] : "Daykeel"}
                {item.results.length > 0 && (
                  <span className="font-normal">
                    {" "}
                    · Local snapshot · v{item.revision}
                  </span>
                )}
              </div>
              <p
                className={
                  found
                    ? "mb-3 text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground wrap-anywhere"
                    : "mb-3 text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere"
                }
                data-answer-caption={found ? "" : undefined}
                dir="auto"
              >
                {item.text}
              </p>
              {item.note && (
                <p
                  role="status"
                  className="mb-3 flex items-start gap-2 text-sm wrap-anywhere [&_svg]:mt-0.5 [&_svg]:shrink-0"
                >
                  {item.outcome === "approved" ? (
                    <Check className="good size-4" />
                  ) : (
                    <CircleX className="size-4" />
                  )}
                  {item.note}
                </p>
              )}
              {plan.action && !item.outcome && live && current && (
                <AgentProposal
                  action={plan.action}
                  question={
                    plan.continuation
                      ? turns[index - 1].question + "\n" + item.question
                      : item.question
                  }
                  onDone={chat.resolve}
                />
              )}
              {plan.action &&
                (item.outcome === "expired" || (!item.outcome && !current)) && (
                  <small>
                    Proposal expired. Ask again to check the current plan.
                  </small>
                )}
              {live && plan.review && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mb-3"
                  onClick={() => review(plan.review)}
                >
                  <Bell /> Review schedule <ArrowUpRight />
                </Button>
              )}
              {live && plan.rate && <Quote request={plan.rate} />}
              {found && stale.has(item.id) && (
                <div
                  role="status"
                  data-stale-answer=""
                  className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-dashed border-border px-3 py-2 text-[13px] text-muted-foreground max-sm:flex-col max-sm:items-start"
                >
                  <span className="min-w-0 flex-1">
                    The plan changed after this answer. Charts show the current
                    plan.
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!!draft}
                    onClick={() => chat.refresh(item.id)}
                  >
                    <RefreshCw /> Update results
                  </Button>
                </div>
              )}
              {item.extraSpendDate && findings}
              <Charts
                key={item.id + (last ? ":latest" : "")}
                charts={answerCharts(plan, l, rows)}
                open={last}
              />
              {live &&
                !found &&
                !plan.clarify &&
                !plan.action &&
                !plan.review &&
                !plan.rate &&
                !item.analysis && (
                  <div
                    role="group"
                    aria-label="Things to check"
                    data-starters=""
                    className="mb-3 flex flex-wrap items-center gap-2 max-sm:*:min-h-11 max-sm:*:text-sm"
                  >
                    {starters.map(([label, question]) => (
                      <Button
                        key={label}
                        size="sm"
                        variant="outline"
                        title={question}
                        onClick={() => send(question)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                )}
              {live &&
                found &&
                current &&
                item.outcome !== "approved" &&
                dials.length > 0 && (
                  <WhatIf
                    key={item.id}
                    dials={dials}
                    onReview={(next) => choose({ turn: item.id, step: next })}
                  />
                )}
              {live && found && (
                <div
                  role="group"
                  aria-label="Next steps"
                  data-next-steps=""
                  className="mb-3 flex flex-wrap items-center gap-2 max-sm:[&_button]:min-h-11 max-sm:[&_button]:text-sm"
                >
                  {current && narrow && (
                    <Button size="sm" variant="outline" onClick={chat.widen}>
                      <CalendarRange /> Include all months
                    </Button>
                  )}
                  {current &&
                    item.outcome !== "approved" &&
                    steps.map((next) => (
                      <Button
                        key={next.id}
                        size="sm-multiline"
                        variant={
                          step && step.step.id === next.id
                            ? "secondary"
                            : "outline"
                        }
                        aria-pressed={!!step && step.step.id === next.id}
                        data-step={next.id}
                        className="max-w-full"
                        onClick={() => choose({ turn: item.id, step: next })}
                      >
                        <span className="wrap-anywhere">{next.label}</span>
                      </Button>
                    ))}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openPlan(item.question)}
                  >
                    <PanelsTopLeft /> Open as a plan
                  </Button>
                  {current &&
                    !item.analysis &&
                    item.results.some((r) => r.facts.length > 0) && (
                      <Explain item={item} model={model} send={explain} />
                    )}
                </div>
              )}
              {step && (
                <AgentProposal
                  key={step.step.id + ":" + step.step.question}
                  action={step.step.action}
                  question={step.step.question}
                  test={
                    step.step.test
                      ? { name: step.step.label, copy: tryCopy }
                      : undefined
                  }
                  onDone={(note, approved) => {
                    choose(undefined);
                    // A stress test leaves no receipt. Nothing changed.
                    if (!step.step.test) chat.settle(note, approved);
                  }}
                />
              )}
              {!item.extraSpendDate && findings}
              {item.analysis && (
                <div
                  data-latest-turn={live ? "" : undefined}
                  className="mt-4 space-y-1 border-l-2 pl-3"
                >
                  <small>Model interpretation · shared excerpt</small>
                  <p
                    className="leading-relaxed whitespace-pre-wrap wrap-anywhere"
                    dir="auto"
                  >
                    {item.analysis}
                  </p>
                </div>
              )}
            </div>
          );
        })}
        {draft && (
          <div data-latest-turn="">
            {!draft.analysis && (
              <TimelineUserMessageRow
                question={draft.question}
                onEdit={editQuestion}
              />
            )}
            <p
              className="mt-4 text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere"
              dir="auto"
            >
              {draft.text}
            </p>
          </div>
        )}
      </div>
      <Dialog open={access} onOpenChange={permissions}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sharing permissions</DialogTitle>
            <DialogDescription>
              {model} receives your questions and recent replies. Individual
              results can be shared with “Explain results”.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-5">
            <div className="rounded-xl border bg-card p-4">
              <Label className="flex w-full justify-between gap-3 text-sm">
                Explain totals automatically
                <Switch
                  aria-label="Explain totals automatically"
                  checked={chat.auto}
                  onCheckedChange={chat.access}
                />
              </Label>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                After a finance question, a second model call can receive this
                account’s cash flow totals, balances, reserve and dates. This
                excludes transaction labels and files.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Applies until you leave Ask Daykeel, change models or reload.
                Additional provider usage may apply.
              </p>
            </div>
            <div className="flex justify-end">
              <Button size="sm" onClick={() => permissions(false)}>
                Done
              </Button>
            </div>
          </div>
        </DialogPopup>
      </Dialog>
      <Dialog open={confirm} onOpenChange={ask}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear this conversation?</DialogTitle>
            <DialogDescription>
              This deletes the messages on this device. Approved changes stay in
              your plan and ledger.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 px-5 pb-5">
            <Button size="sm" variant="outline" onClick={() => ask(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                chat.clear();
                ask(false);
              }}
            >
              Clear messages
            </Button>
          </div>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
