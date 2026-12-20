"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Bell, CalendarClock, MessageSquare } from "lucide-react";
import {
  changeReview,
  frequencies,
  loadReviews,
  nextReviewDate,
  reviewDay,
  reviewsCleared,
  reviewScope,
  runReviews,
  saveReviews,
  topics,
  type AgentReviewRequest,
  type ReviewAction,
} from "@/lib/agent-reviews";
import { dateLabel, dayNumber } from "@/lib/transactions";
import { Badge } from "@/shell/components/ui/badge";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Kpis } from "@/visuals/charts/Kpis";
import { useWork } from "./context";

const labels = {
  cashflow: "Cash flow",
  subscriptions: "Bills and subscriptions",
  audit: "Transaction check",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

// Explicit follow-ups use generic questions, never the local report text.
const prompts = {
  cashflow:
    "Show the cash flow forecast for this plan. When is my balance lowest?",
  subscriptions: "Which bills and subscriptions are coming up in this plan?",
  audit:
    "Check my transactions for duplicates, unusual spending and missing rates.",
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  requested?: AgentReviewRequest | null;
  onAsk: (prompt: string) => void;
  paired?: boolean;
};
type Report = ReturnType<typeof runReviews>["reports"][number];
const displayDate = (date: string) => dateLabel(dayNumber(date), true);

export function AgentReviews({
  open,
  onOpenChange,
  requested,
  onAsk,
  paired,
}: Props) {
  const { l, book, accountName } = useWork();
  const scope = reviewScope(l, paired);
  // Keep open reports live without rerunning other accounts' checks on
  // every tick of a reserve slider behind a closed dialog.
  const visibleLedger = open ? l : null;
  const [state, setState] = useState<ReturnType<typeof runReviews> | null>();
  function refresh(action?: ReviewAction) {
    try {
      const today = reviewDay();
      const saved = loadReviews();
      const result = runReviews(
        action ? changeReview(saved, scope, action, today) : saved,
        book,
        today,
        paired,
      );
      if (action || result.changed) saveReviews(result.rules);
      setState(result);
    } catch {
      setState(null);
    }
  }
  const check = useEffectEvent(() => refresh());
  useEffect(() => {
    let active = true;
    let timer: number;
    function resume() {
      if (!active) return;
      window.clearTimeout(timer);
      if (document.hidden) return;
      check();
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 100);
      timer = window.setTimeout(resume, midnight.getTime() - Date.now());
    }
    queueMicrotask(resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    window.addEventListener(reviewsCleared, resume);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener(reviewsCleared, resume);
    };
  }, [visibleLedger, scope]);

  const reports =
    state?.reports.filter(({ schedule }) => schedule.scope === scope) ?? [];
  const unread = reports.filter(({ schedule }) => schedule.unread);
  const close = () => onOpenChange(false);
  const name = l.space === "Personal" ? accountName : l.space + " sample";
  return (
    <>
      {!open && unread.length > 0 && (
        <div
          role="status"
          className="mx-auto mb-3 flex max-w-(--chat-content-max-width) items-center gap-2 rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-sm"
        >
          <Bell className="size-4 shrink-0 text-icon-muted" aria-hidden />
          <span className="min-w-0 flex-1">
            {unread.length === 1
              ? labels[unread[0].schedule.topic] + " review ready"
              : unread.length + " reviews ready"}
          </span>
          <Button
            size="xs"
            variant="outline"
            onClick={() => onOpenChange(true)}
          >
            View reviews
          </Button>
        </div>
      )}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Recurring reviews</DialogTitle>
            <DialogDescription className="wrap-anywhere">
              {book.activeWorkspace && book.activeWorkspace.name + " · "}
              {name} · Reviews check your ledger on this device, excluding
              what-if scenarios. They run while Daykeel is open and catch up
              when you return.
            </DialogDescription>
          </DialogHeader>
          {state === null ? (
            <p role="alert" className="px-5 pb-5 text-sm">
              Reviews are paused. Daykeel couldn’t read or save schedules on
              this device.
            </p>
          ) : (
            state && (
              <ScheduleForm
                key={[scope, requested?.topic, requested?.frequency].join(":")}
                requested={requested}
                reports={reports}
                today={state.today}
                change={refresh}
                close={close}
                ask={(prompt) => {
                  close();
                  onAsk(prompt);
                }}
              />
            )
          )}
        </DialogPopup>
      </Dialog>
    </>
  );
}

function ScheduleForm({
  requested,
  reports,
  today,
  change,
  ask,
  close,
}: {
  requested: Props["requested"];
  reports: Report[];
  today: string;
  change: (action: ReviewAction) => void;
  ask: Props["onAsk"];
  close: () => void;
}) {
  const [topic, setTopic] = useState<AgentReviewRequest["topic"]>(
    requested?.topic ??
      reports.find((r) => r.schedule.unread)?.schedule.topic ??
      reports[0]?.schedule.topic ??
      "cashflow",
  );
  const active = reports.find(
    ({ schedule }) => schedule.topic === topic,
  )?.schedule;
  const [frequency, setFrequency] = useState<AgentReviewRequest["frequency"]>(
    requested?.frequency ?? active?.frequency ?? "weekly",
  );
  const unchanged = active?.frequency === frequency;
  const next = nextReviewDate(
    unchanged ? active : { started: today, checked: today, frequency },
  );
  return (
    <>
      <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-5">
        <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr] max-sm:[&_[data-slot=select-trigger]]:min-h-11 [&_[data-slot=select-trigger]]:after:inset-x-0">
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Review</span>
            <ChoiceSelect
              label="Review topic"
              value={topic}
              items={topics.map((value) => ({ value, label: labels[value] }))}
              onChange={(value) => {
                setTopic(value);
                const found = reports.find(
                  ({ schedule }) => schedule.topic === value,
                );
                if (found) setFrequency(found.schedule.frequency);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Repeat</span>
            <ChoiceSelect
              label="Review frequency"
              value={frequency}
              items={frequencies.map((value) => ({
                value,
                label: labels[value],
              }))}
              onChange={setFrequency}
            />
          </div>
        </div>
        <p
          className="flex items-center gap-2 text-xs text-muted-foreground"
          role="status"
        >
          <CalendarClock className="size-4 shrink-0" aria-hidden />
          {unchanged ? "Scheduled" : "First check today"} · Next check{" "}
          {displayDate(next)}
        </p>
        {reports.map(({ schedule, answer }) => (
          <Card
            key={schedule.topic}
            aria-label={labels[schedule.topic] + " review"}
            title={labels[schedule.topic]}
            badge={
              schedule.unread ? <Badge variant="info">Unread</Badge> : undefined
            }
            className="p-3 sm:p-4 [&_[data-slot=card-content]]:mt-1 [&_h3]:whitespace-normal"
          >
            <p className="text-xs leading-relaxed text-pretty text-muted-foreground tabular-nums">
              {labels[schedule.frequency]} · Checked{" "}
              {displayDate(schedule.checked)} · Next{" "}
              {displayDate(nextReviewDate(schedule))}
            </p>
            <p className="my-3 text-sm wrap-anywhere">{answer.summary}</p>
            <div className="flex flex-wrap items-center gap-2 max-sm:*:min-h-10">
              <Button
                size="xs"
                variant="outline"
                onClick={() => ask(prompts[schedule.topic])}
              >
                <MessageSquare /> Ask Daykeel
              </Button>
              {schedule.unread && (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    change({ type: "read", topic: schedule.topic })
                  }
                >
                  Mark read
                </Button>
              )}
              <Button
                size="xs"
                variant="outline"
                className="ms-auto"
                onClick={() =>
                  change({ type: "disable", topic: schedule.topic })
                }
              >
                Disable
              </Button>
            </div>
            {answer.facts.length > 0 && (
              <Kpis
                className="mt-4"
                items={answer.facts.map((fact, i) => ({
                  label:
                    (schedule.topic === "cashflow" ? "" : i + 1 + ". ") +
                    fact.label,
                  value: fact.value,
                  hint: fact.detail,
                }))}
              />
            )}
          </Card>
        ))}
      </div>
      <DialogFooter className="max-sm:*:min-h-11">
        <Button size="sm" variant="outline" onClick={close}>
          Done
        </Button>
        <Button
          size="sm"
          disabled={unchanged}
          onClick={() => change({ type: "schedule", topic, frequency })}
        >
          {active ? "Update schedule" : "Schedule review"}
        </Button>
      </DialogFooter>
    </>
  );
}
