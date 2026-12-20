/* Metric and account rows adapted from apps/web/src/components/usage/UsagePage.tsx
 * @ 0cf50e1. Headline adapted from Thesys dashboard metrics/Stat and Kpis
 * @ ddaec48. MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";
import {
  Copy,
  ArrowUpRight,
  CircleCheck,
  AlertTriangle,
  FileUp,
  Plus,
  Wallet,
  ArrowRight,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { Input } from "@/shell/components/ui/input";
import { Card } from "@/shell/components/ui/card";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shell/components/ui/alert";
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
  type Transaction,
} from "@/lib/transactions";
import { formatAmount, amountText, parseAmount } from "@/lib/currencies";
import { personalDraft } from "@/lib/drafts";
import { solveAdvance } from "@/lib/advance";
import { LimitField, LimitGap, RenewalTests } from "./payment-terms";
import { maximumPrice } from "@/lib/solver";

import { Kpis } from "@/visuals/charts/Kpis";
import { TransactionTable } from "./transactions";
import { blocks } from "@/lib/layout-language";
import { answer } from "@/lib/tools";
import { useWork, Input as AmountInput } from "./context";

export function PersonalVerdict({ children }: { children: ReactNode }) {
  const { book, t, l, p, f, show, manage, edit, paired } = useWork();
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const empty =
    !l.transactions.length &&
    l.opening === 0n &&
    !f.blocked &&
    f.series.length <= 1;
  if (empty)
    return (
      <>
        {t.generated && children}
        <Empty size="compact">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Wallet />
            </EmptyMedia>
            <EmptyTitle>
              {book.activeWorkspace
                ? "Add your first transaction"
                : "Start your personal ledger"}
            </EmptyTitle>
            <EmptyDescription>
              Add a payment or import a statement. You can preview a sample CSV
              first.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="@container gap-3">
            <div className="grid w-full gap-2 @min-[17rem]:w-auto @min-[17rem]:grid-cols-[auto_auto]">
              <Button
                size="sm-touch"
                className="text-sm"
                onClick={() => manage("import")}
              >
                <FileUp />
                Import CSV
              </Button>
              <Button
                size="sm-touch"
                className="text-sm"
                variant="outline"
                onClick={() => manage("add")}
              >
                <Plus />
                Add transaction
              </Button>
            </div>
            <span className="text-xs text-muted-foreground">
              {paired
                ? "Entries are saved on your connected desktop."
                : "Entries are saved on this device."}
            </span>
          </EmptyContent>
        </Empty>
      </>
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
      {children}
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
                ? p.personal.skipped?.length
                  ? "Conditional on the advance and skipped charges"
                  : "Conditional on the advance"
                : p.personal?.skipped?.length
                  ? "Conditional on skipped charges"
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
  const { l, manage, openAccounts } = useWork();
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
      <TransactionTable
        rows={entries.slice(0, 6)}
        accountCurrency={l.accountCurrency}
        onSelect={(entry) =>
          entry.transferId ? openAccounts("transfer") : manage(entry.id)
        }
      />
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
      <div className="@container/budget mt-4">
        <div className="grid items-end gap-3 @min-[315px]/budget:grid-cols-2 @min-[475px]/budget:grid-cols-[1fr_1fr_auto]">
          <PlanDate
            label="Purchase date"
            value={p.personal?.spendOn ?? firstDate(l.transactions)}
            change={(spendOn) => edit({ personal: { ...p.personal, spendOn } })}
          />
          <div className="min-w-0 space-y-1">
            <div className="text-xs text-muted-foreground">
              Proposed purchase
            </div>
            <AmountInput
              label="Proposed purchase"
              className="w-full"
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
            className="@min-[315px]/budget:@max-[475px]/budget:col-span-2"
            variant={
              limit === null || limit === p.price ? "outline" : "default"
            }
            disabled={limit === null || limit === p.price}
            onClick={() => limit !== null && edit({ price: limit })}
            size="sm"
          >
            Use limit
          </Button>
        </div>
        {p.price !== 0n && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => edit({}, "collection")}
            >
              Check payment timing <ArrowRight />
            </Button>
            <Button
              variant="ghost-muted"
              size="sm"
              onClick={() => edit({ price: 0n })}
            >
              Remove purchase
            </Button>
          </div>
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
    <Card title="Payment timing" className="tool @container/payment">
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
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-medium tabular-nums text-foreground">
                {formatAmount(tx.amount, tx.currency)}
              </span>
              <span>
                expected {dateLabel(dayNumber(tx.date), true)} · Ledger date
                unchanged
              </span>
            </div>
            <LimitField row={tx} />
          </div>
          <div className="grid items-end gap-3 @min-[315px]/payment:grid-cols-2 @min-[535px]/payment:grid-cols-[1fr_auto_auto]">
            <div className="flex min-w-0 flex-col gap-1">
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
            <div className="flex flex-wrap gap-2 @min-[315px]/payment:@max-[535px]/payment:col-span-2">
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
          </div>
          {paused ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Time off pauses this payment and its advance based on the original
              date. Choose a different payment or clear the time off to include
              it.
            </p>
          ) : (
            <AdvanceProposal row={tx} />
          )}
        </>
      )}
    </Card>
  );
}

function AdvanceProposal({ row }: { row: Transaction }) {
  const { l, p, t, edit, update, notify, f, preferences, draftPaused } =
    useWork();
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
  const renewals = <RenewalTests offer={offer} row={row} />;
  if (!offer)
    return (
      <div className="mt-3 text-xs text-muted-foreground">
        {renewals}
        {!f.blocked && f.breach
          ? "Moving part of this payment earlier cannot protect every date in this plan."
          : null}
        {remove}
      </div>
    );
  if (offer.atLimit)
    return (
      <div className="mt-4 space-y-3 border-t border-border/60 pt-4">
        <LimitGap offer={offer} />
        {renewals}
        {p.price > 0n && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => edit({}, "counter")}
          >
            Adjust purchase budget <ArrowRight />
          </Button>
        )}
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
    if (offer?.limit != null && amount > offer.limit) return;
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
      <Kpis
        items={[
          {
            label: "Minimum early payment",
            value: <span className="font-semibold">{native(amount)}</span>,
            hint: "By " + when(date),
          },
          ...(remainder > 0n
            ? [
                {
                  label: "Remaining payment",
                  value: native(remainder),
                  hint: "On " + when(due),
                },
              ]
            : []),
        ]}
      />
      {!less.blocked && less.breach && (
        <div className="text-xs text-muted-foreground">
          {native(amount - 1n)} would leave{" "}
          {formatAmount(less.breach.balance, l.accountCurrency)} on{" "}
          {dateLabel(less.breach.day, true)}.
        </div>
      )}
      {renewals}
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
        {p.price > 0n && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              edit(
                {
                  personal: {
                    ...p.personal,
                    paymentId: transaction.id,
                    advance: current ?? { amount, date },
                  },
                },
                "counter",
              )
            }
          >
            Adjust purchase budget <ArrowRight />
          </Button>
        )}
      </div>
      {historical && (
        <small>
          Historical scenario. The proposed payment date has passed.
        </small>
      )}
      {applied && !historical && !draftPaused && !f.blocked && !f.breach && (
        <div className="space-y-2 rounded-xl border border-border/60 bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium">Payment request</span>
            <Button
              variant="ghost-muted"
              size="xs"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(draft);
                  notify({ success: "Draft copied." });
                } catch {
                  notify("Select the payment request and copy it manually.");
                }
              }}
            >
              <Copy />
              Copy draft
            </Button>
          </div>
          <div className="draft text-sm leading-relaxed">{draft}</div>
          <div className="text-xs text-muted-foreground">
            {p.personal?.skipped?.length
              ? "Confirm the skipped charges before using this draft. "
              : ""}
            No message sent or payment recorded.
          </div>
        </div>
      )}
    </div>
  );
}
