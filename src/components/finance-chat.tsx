"use client";

import { useRef, useState, useLayoutEffect, useEffect } from "react";
import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  Check,
  CircleX,
  Database,
  Globe2,
  LockKeyhole,
  MessagesSquare,
  Trash2,
} from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Card } from "@/shell/components/ui/card";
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
import { sharePreview, type AgentTurn } from "@/lib/agent";
import type { AgentPlan } from "@/lib/agent-protocol";
import { queryFinance, type FinanceAnswer } from "@/lib/agent-queries";
import type { AgentReviewRequest } from "@/lib/agent-reviews";
import {
  fetchRates,
  type RateQuote,
  type RateRequest,
} from "@/lib/rates-client";
import { AgentProposal } from "./agent-proposal";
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

function Findings({ answer }: { answer: FinanceAnswer }) {
  return (
    <Card
      title={answer.title}
      className="p-4 sm:p-4 [&_[data-slot=card-content]]:mt-2"
    >
      <p className="leading-relaxed wrap-anywhere">{answer.summary}</p>
      {!!answer.facts.length && (
        <dl className="mt-3 divide-y divide-border/50 border-t border-border/50 tabular-nums">
          {answer.facts.map((f, i) => (
            <div
              key={i}
              className="flex items-start justify-between gap-3 pt-2 not-last:pb-2"
            >
              <dt className="min-w-0 wrap-anywhere text-[13px]">
                {f.label}
                {f.detail && <small>{f.detail}</small>}
              </dt>
              <dd className="max-w-[50%] text-right font-medium wrap-anywhere">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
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

function LiveChart({ chart }: { chart: NonNullable<AgentPlan["chart"]> }) {
  const [kind, set] = useState(chart.kind);
  return (
    <div className="my-3 space-y-1.5">
      <small>Live chart · full plan</small>
      <DataView dataset={chart.dataset} kind={kind} onKind={set} />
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
      <Button size="xs" variant="outline" onClick={() => toggle(true)}>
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
            <label className="flex items-center justify-between gap-3 text-sm">
              Include detailed rows
              <Switch
                aria-label="Include detailed rows"
                checked={details}
                onCheckedChange={include}
              />
            </label>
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
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => toggle(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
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
}: {
  chat: ReturnType<typeof useFinanceChat>;
  paired: boolean;
  model: string;
  review: (request?: AgentReviewRequest) => void;
  explain: (excerpt: string) => void;
}) {
  const { l, book, p, accountName, editQuestion, manage } = useWork();
  const { turns, draft, current, latest } = chat;
  const [confirm, show] = useState(false);
  const [access, permissions] = useState(false);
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
  }, [latest?.id, asking, analysis, latest?.analysis]);
  const start = !turns.length && !asking;
  const snapshot = start
    ? queryFinance(l, p, "overview", undefined, book)
    : undefined;
  const empty = l.space === "Personal" && !l.transactions.length;
  return (
    <div ref={anchor} className="min-w-0" data-finance-chat="">
      <div className="sticky top-0 z-10 -mt-2 mb-3 flex items-center justify-between gap-2 bg-background py-2">
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
          <MessagesSquare className="size-4 shrink-0" />
          <span className="truncate">
            {l.space === "Personal" ? accountName : l.space + " sample"} ·
            Finance chat
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <ActionButton
            aria-label="Chat permissions"
            hint={chat.auto ? "Sharing totals" : "Chat permissions"}
            disabled={!!draft}
            onClick={() => permissions(true)}
          >
            {chat.auto ? <Database className="good" /> : <LockKeyhole />}
          </ActionButton>
          <Button
            size="xs"
            variant="outline"
            onClick={() => review()}
            disabled={!!draft}
          >
            <CalendarClock /> Reviews
          </Button>
          {turns.length > 0 && (
            <ActionButton
              aria-label="Clear conversation"
              disabled={!!draft}
              onClick={() => show(true)}
            >
              <Trash2 />
            </ActionButton>
          )}
        </div>
      </div>
      {snapshot && (
        <div className="pt-3 sm:pt-9">
          <h1 className="text-[24px] leading-tight font-medium tracking-tight sm:text-[28px]">
            What’s on your mind?
          </h1>
          <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
            Ask in your own words. I can check a payment, investigate spending
            or preview a change for you to approve.
          </p>
          <Card
            className="mt-6"
            title={empty ? "Start your ledger" : "Your current plan"}
          >
            <p className="mb-4 text-sm wrap-anywhere">{snapshot.summary}</p>
            {empty ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => manage("import")}
                >
                  Import CSV
                </Button>
                <Button size="sm" onClick={() => manage("add")}>
                  Add transaction
                </Button>
              </div>
            ) : (
              <Kpis
                items={snapshot.facts.slice(0, 3).map(({ label, value }) => ({
                  label:
                    label === "Projected closing balance"
                      ? "Projected close"
                      : label,
                  value,
                }))}
              />
            )}
          </Card>
          <div className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
            <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
            <p>
              Your provider gets your question and up to six recent chat turns.{" "}
              {chat.auto
                ? "Automatic explanations share cash flow totals and dates."
                : "Calculations stay here unless you choose to share them."}{" "}
              {paired
                ? "Chat is temporary on this phone."
                : "Chat history is saved on this device."}
            </p>
          </div>
        </div>
      )}
      <div className="space-y-8">
        {turns.map((item, index) => {
          const last = item.id === latest?.id;
          const { plan } = item;
          const live = last && !draft;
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
                className="mb-3 text-[15px] leading-relaxed whitespace-pre-wrap wrap-anywhere"
                dir="auto"
              >
                {item.text}
              </p>
              {item.note && (
                <p className="mb-3 flex items-start gap-2 text-sm">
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
              {item.results.map((answer, i) => (
                <Findings key={i} answer={answer} />
              ))}
              {last && plan.chart && <LiveChart chart={plan.chart} />}
              {live && current && !item.analysis && !!item.results.length && (
                <Explain item={item} model={model} send={explain} />
              )}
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
            <DialogTitle>Chat permissions</DialogTitle>
            <DialogDescription>
              {model} receives your questions and recent chat context.
              Individual results can be shared with “Explain results”.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-5 pb-5">
            <div className="rounded-xl border bg-card p-4">
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                Explain totals automatically
                <Switch
                  aria-label="Explain totals automatically"
                  checked={chat.auto}
                  onCheckedChange={chat.access}
                />
              </label>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                After a finance question, a second model call can receive this
                account’s cash flow totals, balances, reserve and dates. This
                excludes transaction labels and files.
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Applies until you leave this chat, change models or reload.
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
      <Dialog open={confirm} onOpenChange={show}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear this conversation?</DialogTitle>
            <DialogDescription>
              This deletes the messages on this device. Approved changes stay in
              your plan and ledger.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 px-5 pb-5">
            <Button size="sm" variant="outline" onClick={() => show(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                chat.clear();
                show(false);
              }}
            >
              Clear chat
            </Button>
          </div>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
