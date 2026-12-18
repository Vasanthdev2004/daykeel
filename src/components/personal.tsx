/* Metric and account rows adapted from apps/web/src/components/usage/UsagePage.tsx
 * @ 0cf50e1. Headline adapted from Thesys packages/libraries/dashboard/src/components/metrics/Stat
 * @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";
import {
  ArrowDownLeft,
  Copy,
  ArrowUpRight,
  CircleCheck,
  AlertTriangle,
  FileUp,
  Plus,
  Wallet,
  ArrowRight,
} from "lucide-react";
import { TimelineUserMessageRow } from "@/shell/components/chat/TimelineUserMessageRow";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { Input } from "@/shell/components/ui/input";
import { Card } from "@/shell/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/shell/components/ui/alert";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
  EmptyContent,
} from "@/shell/components/ui/empty";
import {
  dateLabel,
  dayNumber,
  firstDate,
  isoDay,
  receipt,
  dateSchema,
  settledValue,
} from "@/lib/transactions";
import { formatAmount, amountText, parseAmount } from "@/lib/currencies";
import { personalDraft } from "@/lib/drafts";
import { solveAdvance } from "@/lib/advance";
import { maximumPrice } from "@/lib/solver";

import { blocks } from "@/lib/layout-language";
import { answer } from "@/lib/tools";
import { useWork, Input as AmountInput } from "./context";

export function PersonalVerdict() {
  const { t, l, p, f, editQuestion, show, manage, edit } = useWork();
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const empty =
    !l.transactions.length &&
    l.opening === 0n &&
    !f.blocked &&
    f.series.length <= 1;
  if (empty)
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Wallet />
          </EmptyMedia>
          <EmptyTitle>Start your personal ledger</EmptyTitle>
          <EmptyDescription>
            Enter a payment or import your statement. You can also try a sample
            CSV before using your own data.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={() => manage("import")}>
              <FileUp />
              Import CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => manage("add")}>
              <Plus />
              Add transaction
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            Saved in this browser. Entries stay on this device.
          </span>
        </EmptyContent>
      </Empty>
    );
  const risk = f.blocked || f.breach;
  const planning = p.personal?.planning;
  const applied =
    planning &&
    [
      planning.fx && "FX stress",
      planning.leave && "Unpaid leave",
      planning.hiring && "Payroll",
      planning.savings && "Savings",
      planning.debt && "Debt",
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <>
      <TimelineUserMessageRow
        question={t.lastPrompt || t.question}
        onEdit={editQuestion}
      />
      <Alert
        role="status"
        variant={risk ? "error" : "success"}
        controlAlignment="first-line"
        className="verdict my-5 border-none bg-transparent px-0 py-0 dark:bg-transparent"
      >
        {risk ? <AlertTriangle /> : <CircleCheck />}
        <AlertTitle>
          {f.blocked
            ? "Rate needed"
            : f.breach
              ? "Reserve at risk"
              : p.personal?.advance &&
                  f.series.some((entry) => entry.id === "advance")
                ? "Conditional on the advance"
                : "On track"}
        </AlertTitle>
        <AlertDescription>
          <p>
            {f.blocked ? (
              <>
                Enter {l.accountCurrency} per {f.blocked.currency} for{" "}
                <InlineButton
                  onClick={() => manage(f.blocked!.transaction!.id)}
                >
                  {f.blocked.label}
                </InlineButton>{" "}
                to calculate your balance.
              </>
            ) : f.breach ? (
              <>
                After {f.breach.label} on{" "}
                <InlineButton onClick={() => show(f.breach!.day)}>
                  {dateLabel(f.breach.day, true)}
                </InlineButton>
                , the projected balance is{" "}
                <strong>{money(f.breach.balance)}</strong>. You need{" "}
                {money(l.reserve - f.breach.balance)} to protect your reserve.
              </>
            ) : (
              <>
                Your lowest projected balance is{" "}
                <InlineButton
                  className="gold"
                  onClick={() => show(f.lowest.day)}
                >
                  {money(f.lowest.balance)}
                </InlineButton>{" "}
                on {dateLabel(f.lowest.day, true)}. Your {money(l.reserve)}{" "}
                reserve holds.
              </>
            )}
          </p>
          {applied && (
            <p className="text-xs">
              Forecast includes {applied}
              {!t.code.includes(blocks.planner) && (
                <>
                  {" "}
                  ·{" "}
                  <InlineButton onClick={() => edit({}, "planner")}>
                    Review plans
                  </InlineButton>
                </>
              )}
            </p>
          )}
        </AlertDescription>
      </Alert>
    </>
  );
}

export function PersonalChanges() {
  const { t, l, update, manage } = useWork();
  if (t.seen === l.revision) return null;
  const prev = t.prior;
  const row = l.transactions.find((row) => row.id === prev?.rowId);
  return (
    <Card title="Saved answer changed" badge="Review" className="notice">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {prev && (
          <>
            <span className="text-muted-foreground">{prev.summary}</span>
            <ArrowRight className="size-4" />
          </>
        )}
        <b>{answer(l, t).summary}</b>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        {row ? (
          <InlineButton onClick={() => manage(row.id)}>
            {row.label} · {formatAmount(row.amount, row.currency)} · {row.date}
          </InlineButton>
        ) : (
          prev?.source
        )}
        <Button
          size="xs"
          variant="outline"
          onClick={() => update({ seen: l.revision, prior: undefined })}
        >
          Mark reviewed
        </Button>
      </div>
    </Card>
  );
}

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-medium text-foreground tabular-nums wrap-anywhere">
        {value}
      </dd>
    </div>
  );
}

export function LedgerTable() {
  const { l, manage } = useWork();
  if (!l.transactions.length) return null;
  const entries = l.transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Card
      title="Transactions"
      badge={String(entries.length)}
      actions={
        <Button size="xs" variant="ghost-muted" onClick={() => manage("list")}>
          View all <ArrowUpRight />
        </Button>
      }
    >
      {entries.slice(0, 6).map((row) => {
        const value = settledValue(row, l.accountCurrency);
        return (
          <Button
            key={row.id}
            size="multiline"
            variant="ghost"
            className="w-full min-w-0 justify-start gap-3 py-2 text-left"
            onClick={() => manage(row.id)}
          >
            {row.amount > 0n ? (
              <ArrowDownLeft className="text-success-foreground" />
            ) : (
              <ArrowUpRight />
            )}
            <span className="min-w-0 grow">
              <span className="block truncate">{row.label}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                {dateLabel(dayNumber(row.date), true)} · {row.status}
                {row.transferId
                  ? " · Transfer"
                  : row.transferCandidate
                    ? " · Unmatched transfer"
                    : ""}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              {formatAmount(row.amount, row.currency)}
              {row.currency !== l.accountCurrency && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {value === null
                    ? "Rate needed"
                    : formatAmount(value, l.accountCurrency)}
                </span>
              )}
            </span>
          </Button>
        );
      })}
    </Card>
  );
}

function PlanDate({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        size="sm"
        className="text-foreground"
        type="date"
        min="1900-01-01"
        max="2199-12-31"
        aria-label={label}
        value={value}
        onChange={(e) => {
          const d = e.currentTarget.value;
          if (dateSchema.safeParse(d).success) change(d);
        }}
      />
    </label>
  );
}

export function SpendingLimit() {
  const { l, p, edit } = useWork();
  if (!l.transactions.length && l.opening === 0n) return null;
  const limit = maximumPrice(l, p);
  return (
    <Card title="Spending limit" badge={l.accountCurrency} className="tool">
      <div className="decision-dashboard-stat flex flex-wrap items-baseline gap-2">
        <strong className="decision-dashboard-card-headline text-2xl font-semibold tabular-nums">
          {limit === null
            ? "Unavailable"
            : formatAmount(limit, l.accountCurrency)}
        </strong>
        <span className="text-xs text-muted-foreground">
          {limit === null
            ? "Resolve missing rates or the existing shortfall first."
            : "available after protecting every commitment"}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <PlanDate
          label="Purchase date"
          value={p.personal?.spendOn ?? firstDate(l.transactions)}
          change={(spendOn) => edit({ personal: { ...p.personal, spendOn } })}
        />
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">Proposed purchase</div>
          <AmountInput
            label="Proposed purchase"
            prefix={l.accountCurrency}
            text={amountText(p.price, l.accountCurrency)}
            inputMode="decimal"
            onText={(value) => {
              const price = parseAmount(value, l.accountCurrency);
              if (price === null || price < 0n) return false;
              edit({ price });
              return true;
            }}
          />
        </div>
        <Button
          disabled={limit === null || limit === p.price}
          onClick={() => limit !== null && edit({ price: limit })}
          size="sm"
        >
          Use limit
        </Button>
        {p.price !== 0n && (
          <Button
            variant="ghost-muted"
            size="sm"
            onClick={() => edit({ price: 0n })}
          >
            Remove purchase
          </Button>
        )}
      </div>
    </Card>
  );
}

export function PaymentTiming() {
  const { l, p, edit, manage } = useWork();
  if (!l.transactions.length) return null;
  const tx = receipt(l.transactions, p.personal?.paymentId);
  const incoming = l.transactions.filter(
    (row) =>
      row.status === "planned" &&
      row.amount > 0n &&
      !row.transferId &&
      !row.transferCandidate,
  );
  const leave = p.personal?.planning?.leave;
  const paused = tx && leave && tx.date >= leave.start && tx.date <= leave.end;
  const payOn = p.personal?.payOn ?? tx?.date;
  const move = (date: string) =>
    tx &&
    edit({
      personal: {
        ...p.personal,
        paymentId: tx.id,
        payOn: date,
        advance: undefined,
      },
    });
  const delayed = tx && isoDay(dayNumber(tx.date) + 14);
  return (
    <Card title="Payment timing" className="tool">
      {!tx || !payOn ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            Add a planned invoice or income to test a different payment date.
          </span>
          <Button size="sm" variant="outline" onClick={() => manage("add")}>
            Add transaction
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-4 text-sm text-muted-foreground">
            {formatAmount(tx.amount, tx.currency)} expected{" "}
            {dateLabel(dayNumber(tx.date), true)}. The original date stays on
            the ledger.
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
              <span className="text-xs text-muted-foreground">
                Planned payment
              </span>
              <ChoiceSelect
                label="Planned payment"
                items={incoming.map((row) => ({
                  label: row.label + " · " + row.date,
                  value: row.id,
                }))}
                value={tx.id}
                onChange={(paymentId) =>
                  edit({
                    personal: {
                      ...p.personal,
                      paymentId,
                      payOn: undefined,
                      advance: undefined,
                    },
                  })
                }
              />
            </div>
            <PlanDate
              label="Scenario payment date"
              value={payOn}
              change={move}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={
                !dateSchema.safeParse(delayed).success || delayed === payOn
              }
              onClick={() => delayed && move(delayed)}
            >
              Two weeks late
            </Button>
            {payOn !== tx.date && (
              <Button
                size="sm"
                variant="ghost-muted"
                onClick={() => move(tx.date)}
              >
                Restore date
              </Button>
            )}
          </div>
          {paused ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Time off pauses this payment and its advance based on the original
              date. Choose a different payment or clear the time off to include
              it.
            </p>
          ) : (
            <AdvanceProposal />
          )}
        </>
      )}
    </Card>
  );
}

function AdvanceProposal() {
  const { l, p, t, edit, update, notify, f, preferences } = useWork();
  const offer = solveAdvance(l, p);
  const current = p.personal?.advance;
  const remove = current && (
    <Button
      variant="ghost-muted"
      size="sm"
      onClick={() => edit({ personal: { ...p.personal, advance: undefined } })}
    >
      Remove advance
    </Button>
  );
  if (!offer)
    return (
      <div className="mt-3 text-xs text-muted-foreground">
        {!f.blocked && f.breach
          ? "Moving part of this payment earlier cannot protect every date in this plan."
          : null}
        {remove}
      </div>
    );
  const { amount, remainder, transaction, date, due, less } = offer;
  const native = (amount: bigint) => formatAmount(amount, transaction.currency);
  const historical = date < new Date().toISOString().slice(0, 10);
  const applied =
    current?.amount === amount &&
    current.date === date &&
    t.seen === l.revision;
  function tryAmount(amount: bigint) {
    const personal = {
      ...p.personal,
      paymentId: transaction.id,
      advance: amount ? { amount, date } : undefined,
    };
    update({ plan: { ...p, personal }, seen: l.revision, prior: undefined });
  }
  const when = (date: string) => dateLabel(dayNumber(date), true);
  const draft = personalDraft(
    transaction.currency,
    amount,
    remainder,
    date,
    due,
    preferences.draftLanguage,
  );
  return (
    <div className="mt-4 space-y-3 border-t border-border/60 pt-4">
      <div className="text-sm font-medium">Minimum early payment</div>
      <div className="text-sm">
        <strong>{native(amount)}</strong> by {when(date)}
        {remainder > 0n && (
          <>
            {" "}
            · {native(remainder)} on {when(due)}
          </>
        )}
      </div>
      {!less.blocked && less.breach && (
        <div className="text-xs text-muted-foreground">
          {native(amount - 1n)} would leave{" "}
          {formatAmount(less.breach.balance, l.accountCurrency)} on{" "}
          {dateLabel(less.breach.day, true)}.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {applied ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => tryAmount(amount - 1n)}
          >
            Try {native(amount - 1n)}
          </Button>
        ) : (
          <Button size="sm" onClick={() => tryAmount(amount)}>
            Try {native(amount)} early
          </Button>
        )}
        {remove}
      </div>
      {historical && (
        <small>
          Historical scenario. The proposed payment date has passed.
        </small>
      )}
      {applied && !historical && (
        <div className="space-y-2 rounded-xl border border-border/60 bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Payment request</span>
            <Button
              variant="ghost-muted"
              size="xs"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft);
                  notify("Draft copied.");
                } catch {
                  notify("Select the payment request and copy it manually.");
                }
              }}
            >
              <Copy />
              Copy draft
            </Button>
          </div>
          <p className="draft text-sm">{draft}</p>
          <small>Proposal only. No message sent or payment recorded.</small>
        </div>
      )}
    </div>
  );
}
