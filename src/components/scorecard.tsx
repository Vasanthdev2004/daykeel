"use client";

import { useId, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Target,
  XCircle,
} from "lucide-react";
import { accountName } from "@/lib/accounts";
import { localDay } from "@/lib/agent-actions";
import {
  amountText,
  formatAmount,
  minorDigits,
  parseAmount,
} from "@/lib/currencies";
import {
  changeScorecard,
  recordedOutcome,
  scorecardForecast,
  scorecardSummary,
  type DecisionScorecard,
} from "@/lib/scorecard";
import type { Decision, Workspace } from "@/lib/tools";
import { dateLabel, dateSchema, dayNumber, isoDay } from "@/lib/transactions";
import { SettingsGroup } from "@/shell/components/settings/SettingsGroup";
import { Badge } from "@/shell/components/ui/badge";
import { Button } from "@/shell/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { Radio, RadioGroup } from "@/shell/components/ui/radio-group";
import { Textarea } from "@/shell/components/ui/textarea";
import { Kpis } from "@/visuals/charts/Kpis";

type Props = {
  workspace: Workspace;
  onUpdate: (next: Workspace) => void;
  onClose: () => void;
  onSelect: (id: string) => void;
};

const titles = {
  track: "Track decision",
  edit: "Edit tracking",
  review: "Record outcome",
  revise: "Edit outcome",
  view: "Review details",
  remove: "Stop tracking?",
};
type Screen = keyof typeof titles;
const date = (iso: string) => dateLabel(dayNumber(iso), true);
const results = { met: "Goal met", missed: "Goal missed" } as const;

function ReviewList({
  workspace,
  today,
  open,
}: {
  workspace: Workspace;
  today: string;
  open: (id: string, screen: Screen) => void;
}) {
  const summary = scorecardSummary(workspace, today);
  const { groups, reviewed, successRate, met } = summary;
  const sections = [
    ["Due for review", groups.due],
    ["Coming up", groups.upcoming],
    ["Reviewed", groups.reviewed],
    [summary.tracked ? "Not tracked" : "Choose a decision", groups.untracked],
  ] as const;
  return (
    <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5">
      {summary.tracked > 0 && (
        <div className="space-y-2">
          <Kpis
            items={[
              { label: "Tracked", value: summary.tracked },
              { label: "Due now", value: summary.due },
              { label: "Reviewed", value: reviewed },
              {
                label: "Success rate",
                value: successRate === null ? "—" : successRate + "%",
              },
            ]}
          />
          <p className="text-xs text-muted-foreground">
            {reviewed
              ? met + " of " + reviewed + " reviewed goals met."
              : "Success rate appears after the first review."}
          </p>
        </div>
      )}
      {sections.map(
        ([title, items]) =>
          items.length > 0 && (
            <section className="space-y-2" key={title}>
              <h3 className="flex items-center gap-2 text-sm font-medium">
                {title} <Badge variant="secondary">{items.length}</Badge>
              </h3>
              <SettingsGroup>
                {items.map((decision) => {
                  const card = decision.scorecard;
                  const outcome = card && recordedOutcome(card);
                  const active = decision.id === workspace.active;
                  const action = outcome ? "View" : card ? "Review" : "Track";
                  const due = card && card.reviewDate <= today;
                  return (
                    <div
                      key={decision.id}
                      className="flex items-center gap-3 p-3 sm:px-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-medium wrap-anywhere">
                            {decision.name}
                          </span>
                          {active && <Badge variant="secondary">Current</Badge>}
                        </div>
                        {card && (
                          <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">
                            {card.expected}
                          </p>
                        )}
                        {card ? (
                          <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                            {outcome ? (
                              <>
                                {outcome.result === "met" ? (
                                  <CheckCircle2 className="good size-3.5" />
                                ) : (
                                  <XCircle className="bad size-3.5" />
                                )}
                                {results[outcome.result]} ·{" "}
                                {date(outcome.reviewedOn)}
                              </>
                            ) : (
                              <>
                                <CalendarClock className="size-3.5 shrink-0" />
                                {card.outcome?.reopened && "Reopened · "}
                                {card.reviewDate === today
                                  ? "Due today"
                                  : (due ? "Overdue · " : "") +
                                    date(card.reviewDate)}
                              </>
                            )}
                          </p>
                        ) : (
                          <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">
                            {decision.lastPrompt || decision.question}
                          </p>
                        )}
                      </div>
                      <Button
                        variant={
                          (!card && active) || (!outcome && due)
                            ? "default"
                            : "outline"
                        }
                        size="sm-touch"
                        aria-label={action + " " + decision.name}
                        onClick={() =>
                          open(
                            decision.id,
                            outcome ? "view" : card ? "review" : "track",
                          )
                        }
                      >
                        {action}
                      </Button>
                    </div>
                  );
                })}
              </SettingsGroup>
            </section>
          ),
      )}
    </div>
  );
}

function Baseline({
  snapshot,
  card,
  details,
}: {
  snapshot: DecisionScorecard["forecast"];
  card?: DecisionScorecard;
  details: boolean;
}) {
  const { currency, low, reserve, closing } = snapshot;
  const money = (value: bigint) => formatAmount(value, currency);
  const actual = details ? card?.outcome?.amount : undefined;
  const delta = actual === undefined ? undefined : actual - low.amount;
  return (
    <SettingsGroup>
      <div className="space-y-3 p-3 sm:p-4">
        <p className="text-xs text-muted-foreground">
          {card ? "Forecast saved " + date(card.trackedOn) : "Forecast to save"}{" "}
          · {currency}
        </p>
        <Kpis
          items={[
            {
              label: "Forecast low",
              value: money(low.amount),
              tone: low.amount < reserve ? "bad" : undefined,
              hint: low.date && date(low.date),
            },
            { label: "Reserve", value: money(reserve) },
            { label: "Closing", value: money(closing) },
          ]}
        />
      </div>
      {actual !== undefined && delta !== undefined && (
        <div className="space-y-1 p-3 sm:p-4">
          <Kpis
            items={[
              {
                label: "Actual low",
                value: money(actual),
                tone: actual < reserve ? "bad" : "good",
              },
              {
                label: "Against forecast",
                value: (delta > 0n ? "+" : "") + money(delta),
              },
            ]}
          />
          <p className="text-xs text-muted-foreground">
            {actual < reserve
              ? money(reserve - actual) + " below the saved reserve."
              : "The saved reserve held."}
          </p>
        </div>
      )}
    </SettingsGroup>
  );
}

function ReviewForm({
  workspace,
  decision,
  screen,
  today,
  onUpdate,
  onSelect,
  back,
  navigate,
}: Pick<Props, "workspace" | "onUpdate" | "onSelect"> & {
  decision: Decision;
  screen: Screen;
  today: string;
  back: () => void;
  navigate: (screen: Screen) => void;
}) {
  const prefix = useId();
  const [error, setError] = useState<{ field: string; message: string }>();
  const card = decision.scorecard;
  const outcome = card?.outcome;
  const snapshot = card?.forecast ?? scorecardForecast(workspace, decision);
  const tracking = screen === "track" || screen === "edit";
  const details = screen === "view";
  const removing = screen === "remove";
  const currency = snapshot?.currency ?? workspace.ledger.accountCurrency;
  const digits = minorDigits(currency);
  const fields = tracking
    ? ([
        ["rationale", "Why this decision?", "Explain why you chose this plan."],
        ["expected", "Expected result", "Describe the result you expect."],
      ] as const)
    : ([
        ["observed", "What happened?", "Describe the result you observed."],
        [
          "reason",
          "Why did it turn out this way?",
          "Explain what led to this result.",
        ],
      ] as const);
  function input(name: string) {
    const invalid = error?.field === name;
    return {
      id: prefix + name,
      name,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? prefix + "error" : undefined,
    };
  }
  function finish(change: Parameters<typeof changeScorecard>[2]) {
    const next = changeScorecard(workspace, decision, change, today);
    if (!next) {
      setError({
        field: "",
        message: "Couldn’t save this review. Check the decision and try again.",
      });
      return;
    }
    onUpdate(next);
    back();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (removing) return finish({ type: "remove" });
    if (!snapshot || details) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (key: string) => String(data.get(key) ?? "").trim();
    function invalid(field: string, message: string) {
      setError({ field, message });
      const el =
        field === "result"
          ? form.querySelector<HTMLElement>('[role="radio"]')
          : form.elements.namedItem(field);
      if (el instanceof HTMLElement) el.focus();
    }
    const result = read("result");
    if (!tracking && result !== "met" && result !== "missed")
      return invalid("result", "Choose whether you met the goal.");
    for (const [field, , message] of fields) {
      if (!read(field)) return invalid(field, message);
    }
    if (tracking) {
      const reviewDate = read("reviewDate");
      if (!dateSchema.safeParse(reviewDate).success)
        return invalid("reviewDate", "Choose a valid review date.");
      return finish({
        type: screen,
        rationale: read("rationale"),
        expected: read("expected"),
        reviewDate,
      });
    }
    const raw = read("amount").replace(/^−/, "-");
    const amount = raw ? parseAmount(raw, currency) : undefined;
    if (amount === null)
      return invalid(
        "amount",
        digits
          ? "Enter an amount with up to " + digits + " decimal places."
          : "Enter a whole amount.",
      );
    if (result === "met" || result === "missed")
      finish({
        type: "review",
        result,
        observed: read("observed"),
        reason: read("reason"),
        amount,
      });
  }
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={submit}
      noValidate
      autoComplete="off"
      onChange={() => setError(undefined)}
    >
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-5">
        {removing ? (
          <p className="text-sm">
            This removes the saved forecast, goal and review notes. The decision
            and ledger stay unchanged.
          </p>
        ) : (
          <>
            {snapshot ? (
              <Baseline snapshot={snapshot} card={card} details={details} />
            ) : (
              <p role="alert" className="text-sm">
                Add the missing exchange rate to this decision before tracking
                its forecast.
              </p>
            )}
            {card && !tracking && (
              <div className="space-y-3 text-sm wrap-anywhere">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs text-muted-foreground">
                    Review date · {date(card.reviewDate)}
                  </span>
                  {screen === "review" && (
                    <Button
                      size="sm-touch"
                      variant="outline"
                      onClick={() => navigate("edit")}
                    >
                      Edit tracking
                    </Button>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Expected result
                  </p>
                  <p className="whitespace-pre-wrap">{card.expected}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Why this decision?
                  </p>
                  <p className="whitespace-pre-wrap">{card.rationale}</p>
                </div>
              </div>
            )}
            {details && outcome ? (
              <SettingsGroup className="text-sm wrap-anywhere">
                <div className="space-y-2 p-3 sm:p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={outcome.result === "met" ? "success" : "warning"}
                    >
                      {results[outcome.result]}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Recorded {date(outcome.reviewedOn)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap">{outcome.observed}</p>
                  <p className="whitespace-pre-wrap text-muted-foreground">
                    {outcome.reason}
                  </p>
                </div>
              </SettingsGroup>
            ) : (
              snapshot && (
                <>
                  {!tracking && (
                    <div className="space-y-2">
                      <span
                        id={prefix + "result"}
                        className="text-sm font-medium"
                      >
                        Did you meet your goal?
                      </span>
                      <RadioGroup
                        name="result"
                        aria-labelledby={prefix + "result"}
                        defaultValue={outcome?.result}
                        aria-invalid={error?.field === "result" || undefined}
                        className="flex-row gap-2"
                      >
                        {Object.entries(results).map(([value, label]) => (
                          <Label
                            className="min-h-11 flex-1 cursor-pointer rounded-lg border border-border px-2 text-sm has-data-checked:border-ring has-data-checked:bg-muted/60 sm:px-3"
                            key={value}
                          >
                            <Radio value={value} aria-label={label} />
                            {label}
                          </Label>
                        ))}
                      </RadioGroup>
                      {outcome?.reopened && (
                        <p className="text-xs text-muted-foreground">
                          Previous answers are a draft until you save this
                          review.
                        </p>
                      )}
                    </div>
                  )}
                  {fields.map(([name, label]) => (
                    <div key={name} className="grid gap-2">
                      <Label htmlFor={prefix + name} className="text-sm">
                        {label}
                      </Label>
                      <Textarea
                        {...input(name)}
                        rows={2}
                        required
                        maxLength={600}
                        defaultValue={
                          name === "rationale" || name === "expected"
                            ? card?.[name]
                            : outcome?.[name]
                        }
                      />
                    </div>
                  ))}
                  {tracking ? (
                    <div className="grid gap-2">
                      <Label
                        htmlFor={prefix + "reviewDate"}
                        className="text-sm"
                      >
                        Review date
                      </Label>
                      <Input
                        {...input("reviewDate")}
                        type="date"
                        size="lg"
                        required
                        defaultValue={
                          card?.reviewDate ?? isoDay(dayNumber(today) + 7)
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        The saved forecast stays fixed when you edit the plan.
                      </p>
                    </div>
                  ) : (
                    <div className="grid gap-2">
                      <Label htmlFor={prefix + "amount"} className="text-sm">
                        Actual lowest balance ({currency})
                      </Label>
                      <Input
                        {...input("amount")}
                        size="lg"
                        placeholder="e.g. −300"
                        defaultValue={
                          outcome?.amount === undefined
                            ? ""
                            : amountText(outcome.amount, currency)
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        Optional. Enter the lowest balance you observed over the
                        same period.
                      </p>
                    </div>
                  )}
                </>
              )
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                size="sm-touch"
                variant="ghost"
                onClick={() => onSelect(decision.id)}
              >
                Open decision <ArrowUpRight />
              </Button>
              {(screen === "edit" || details) && (
                <Button
                  size="sm-touch"
                  variant="ghost-destructive"
                  onClick={() => navigate("remove")}
                >
                  Stop tracking
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {error && (
        <p
          role="alert"
          id={prefix + "error"}
          className="px-5 pb-3 text-sm text-destructive-foreground"
        >
          {error.message}
        </p>
      )}
      <DialogFooter className="shrink-0 flex-row flex-wrap justify-end px-5 py-3 max-sm:[&_button]:min-h-11">
        <Button
          variant="outline"
          onClick={back}
          className={details ? "max-sm:order-last max-sm:w-full" : undefined}
        >
          {details ? "Back" : "Cancel"}
        </Button>
        {details ? (
          <>
            <Button
              variant="outline"
              className="max-sm:flex-1 max-sm:px-2"
              onClick={() => finish({ type: "reopen" })}
            >
              Reopen review
            </Button>
            <Button
              className="max-sm:flex-1 max-sm:px-2"
              onClick={() => navigate("revise")}
            >
              Edit outcome
            </Button>
          </>
        ) : (
          <Button
            type="submit"
            variant={removing ? "destructive" : "default"}
            disabled={!snapshot && !removing}
            className="max-sm:grow"
          >
            {removing
              ? "Stop tracking"
              : tracking
                ? screen === "edit"
                  ? "Save changes"
                  : "Track decision"
                : "Save outcome"}
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

export function Scorecard({ workspace, onUpdate, onClose, onSelect }: Props) {
  const [page, setPage] = useState<{ id: string; screen: Screen }>();
  const decision = page && workspace.tools.find((d) => d.id === page.id);
  const today = localDay();
  const name =
    workspace.ledger.space === "Personal"
      ? accountName(workspace)
      : workspace.ledger.space + " sample";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        className="max-w-xl overflow-hidden max-sm:pb-safe"
        closeButtonSize="icon-xl"
        data-scorecard=""
      >
        <DialogHeader className="shrink-0 gap-1 px-5 pt-5 pb-4 max-sm:pt-4">
          <DialogTitle className="flex items-center gap-2 pe-10">
            <Target className="size-5 shrink-0 text-icon-muted" />
            {page && decision ? titles[page.screen] : "Decision scorecard"}
          </DialogTitle>
          <DialogDescription className="line-clamp-2 pe-8 wrap-anywhere">
            {decision
              ? decision.name
              : name + " · Compare your forecast with the outcome."}
          </DialogDescription>
        </DialogHeader>
        {page && decision ? (
          <ReviewForm
            key={[
              workspace.ledger.accountId ?? workspace.ledger.space,
              decision.id,
              page.screen,
            ].join("/")}
            workspace={workspace}
            today={today}
            decision={decision}
            onSelect={onSelect}
            onUpdate={onUpdate}
            screen={page.screen}
            navigate={(screen) => setPage({ ...page, screen })}
            back={() => setPage(undefined)}
          />
        ) : (
          <ReviewList
            workspace={workspace}
            today={today}
            open={(id, screen) => setPage({ id, screen })}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}
