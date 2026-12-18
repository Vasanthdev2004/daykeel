/* Adapted from apps/web/src/components/usage/UsagePage.tsx (Metric)
 * and settings/settingsLayout.tsx @ 0cf50e1, and Thesys packages/libraries/
 * dashboard/src/components/metrics/KeyValues/KeyValues.tsx @ ddaec48.
 * MIT, see LICENSE.shell and LICENSE.visuals. */
"use client";

import { useState } from "react";
import {
  CalendarSync,
  ChevronRight,
  List,
  LockKeyhole,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import { previewBills, scheduledBills, type BillDraft } from "@/lib/spending";
import { Kpis } from "@/visuals/charts/Kpis";
import { RenewalCalendar } from "@/visuals/charts/RenewalCalendar";
import {
  accountValue,
  amountText,
  formatAmount,
  parseAmount,
} from "@/lib/currencies";
import {
  annualRenewalCosts,
  confirmRenewal,
  subscriptionCost,
  subscriptions,
  type Suggestion,
} from "@/lib/recurring";
import {
  dateLabel,
  dayNumber,
  isoDay,
  type Transaction,
} from "@/lib/transactions";
import {
  SettingsRow,
  SettingsSection,
} from "@/shell/components/settings/settingsLayout";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Badge } from "@/shell/components/ui/badge";
import { Button } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shell/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shell/components/ui/empty";
import { Input } from "@/shell/components/ui/input";
import { useWork } from "./context";
import { CurrencyPicker } from "./currency-picker";

function cost(rows: Transaction[], accountCurrency: string) {
  const total = subscriptionCost(rows, accountCurrency);
  return total === null ? "Rate needed" : formatAmount(total, accountCurrency);
}

function RenewalTotals({
  included,
  skipped,
}: {
  included: Transaction[];
  skipped: Transaction[];
}) {
  const {
    l: { accountCurrency },
    fx,
  } = useWork();
  const next = included.find((row) => row.date >= fx.today);
  const saved = subscriptionCost(skipped, accountCurrency);
  const hasSavings = saved !== null && saved > 0n;
  const total = {
    label: "In this plan",
    value: included.length ? (
      cost(included, accountCurrency)
    ) : (
      <span className="text-muted-foreground font-normal">
        {cost(included, accountCurrency)}
      </span>
    ),
  };
  const savings = {
    label: hasSavings ? "Proposed savings" : "Savings",
    value:
      saved === null ? (
        "Rate needed"
      ) : (
        <span
          className={
            saved === 0n ? "text-muted-foreground font-normal" : undefined
          }
        >
          {formatAmount(saved, accountCurrency)}
        </span>
      ),
    tone: hasSavings ? ("good" as const) : undefined,
  };
  return (
    <Kpis
      items={[
        ...(hasSavings ? [savings, total] : [total, savings]),
        {
          label: "Next renewal",
          value: next ? (
            <time
              dateTime={next.date}
              className="@max-[22rem]/kpis:text-xs"
              title={next.date}
            >
              {dateLabel(dayNumber(next.date), true)}
            </time>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">
              None scheduled
            </span>
          ),
        },
      ]}
    />
  );
}

function EditCharge({ row }: { row: Transaction }) {
  const { manage } = useWork();
  return (
    <ActionButton
      size="icon-xs"
      aria-label={"Edit " + row.label + " · " + row.date}
      onClick={() => manage(row.id)}
    >
      <Pencil />
    </ActionButton>
  );
}

function ProposedRenewal({
  suggestion,
  today,
}: {
  suggestion: Suggestion;
  today: string;
}) {
  const { last, previous } = suggestion;
  const { l, setLedger, notify } = useWork();
  const [date, setDate] = useState(suggestion.date);
  const [amount, setAmount] = useState(amountText(-last.amount, last.currency));
  const [rate, setRate] = useState(last.rate ?? "");
  const [error, setError] = useState("");
  const native = parseAmount(amount.trim(), last.currency);
  const settlement =
    native && native > 0n
      ? accountValue(native, last.currency, l.accountCurrency, rate.trim())
      : null;
  const foreign = last.currency !== l.accountCurrency;
  const earliest = isoDay(dayNumber(last.date > today ? last.date : today) + 1);
  return (
    <SettingsRow
      title={
        <span className="flex items-center gap-1">
          <span className="wrap-anywhere">{last.label}</span>
          <EditCharge row={last} />
        </span>
      }
      description={
        <span className="wrap-anywhere">
          {previous ? (
            <>
              {dateLabel(dayNumber(previous.date), true)} ·{" "}
              {formatAmount(-previous.amount, previous.currency)} →{" "}
            </>
          ) : (
            "Marked as subscription · "
          )}
          {dateLabel(dayNumber(last.date), true)} ·{" "}
          {formatAmount(-last.amount, last.currency)}
          {previous && last.amount !== previous.amount && (
            <Badge
              size="sm"
              variant={last.amount > previous.amount ? "success" : "secondary"}
              className="ml-1.5 tabular-nums"
            >
              {last.amount < previous.amount ? "+" : ""}
              {formatAmount(previous.amount - last.amount, last.currency)}
            </Badge>
          )}
          <br />
          {last.source}
        </span>
      }
    >
      <form
        className="mt-3 mb-2 space-y-2"
        onChange={() => setError("")}
        onSubmit={(event) => {
          event.preventDefault();
          if (!native || native <= 0n)
            return setError(
              "Enter a positive " +
                last.currency +
                " amount with the correct decimal places.",
            );
          if (settlement === null)
            return setError(
              "Enter a positive " +
                l.accountCurrency +
                " rate with up to 8 decimal places.",
            );
          const row = confirmRenewal(
            l.transactions,
            {
              sourceId: last.id,
              date,
              amount: -native,
              rate: rate.trim(),
              id: crypto.randomUUID(),
            },
            today,
            l.accountCurrency,
          );
          if (!row)
            return setError(
              "Check the date and existing charges. A similar renewal may already be recorded.",
            );
          setLedger({ transactions: [...l.transactions, row] });
          notify({ success: "Added " + row.label + " to planned renewals." });
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-[1_1_9rem] gap-1 text-xs text-muted-foreground">
            Renewal date
            <Input
              nativeInput
              type="date"
              size="compact"
              aria-label={"Renewal date for " + last.label}
              required
              min={earliest}
              max="2199-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="grid min-w-0 flex-[1_1_6rem] gap-1 text-xs text-muted-foreground">
            Amount · {last.currency}
            <Input
              size="compact"
              aria-label={"Renewal amount for " + last.label}
              required
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          {foreign && (
            <label className="grid min-w-0 flex-[1_1_7rem] gap-1 text-xs text-muted-foreground">
              {l.accountCurrency} per {last.currency}
              <Input
                size="compact"
                aria-label={
                  "Assumed " + l.accountCurrency + " rate for " + last.label
                }
                required
                inputMode="decimal"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
            </label>
          )}
          <Button
            type="submit"
            size="compact"
            aria-label={"Confirm renewal for " + last.label}
            disabled={l.transactions.length >= 500}
          >
            Confirm renewal
          </Button>
        </div>
        {foreign && settlement !== null && (
          <div className="text-xs text-muted-foreground">
            Estimated charge at this rate ·{" "}
            {formatAmount(settlement, l.accountCurrency)}
          </div>
        )}
        {error && (
          <div role="alert" className="text-xs text-destructive-foreground">
            {error}
          </div>
        )}
      </form>
    </SettingsRow>
  );
}

function ScheduleDialog({ close }: { close: () => void }) {
  const { l, accountName, setLedger, notify, fx } = useWork();
  const [draft, setDraft] = useState<BillDraft>({
    kind: "bill",
    label: "",
    amount: "",
    currency: l.accountCurrency,
    rate: "",
    first: fx.today,
    interval: "monthly",
    count: 3,
  });
  const [review, setReview] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const change = (patch: Partial<BillDraft>) =>
    setDraft({ ...draft, ...patch });
  const { error, rows, duplicates } = previewBills(l, draft, fx.today);
  const foreign = draft.currency !== l.accountCurrency;
  const entry = rows[0];
  const amount = entry && -entry.amount;
  const amountLabel = entry && formatAmount(amount, entry.currency);
  const settlement =
    entry &&
    accountValue(amount, entry.currency, l.accountCurrency, entry.rate);
  const field = "grid min-w-0 gap-1.5 text-xs text-muted-foreground";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            setAttempted(true);
            if (error) return;
            if (!review) return setReview(true);
            // Recomputed from the current ledger on every render, including during review.
            const planned = rows.map((row) => ({
              ...row,
              id: crypto.randomUUID(),
            }));
            setLedger({ transactions: [...l.transactions, ...planned] });
            notify({
              success:
                "Added " +
                planned.length +
                (planned.length === 1
                  ? " planned charge."
                  : " planned charges."),
            });
            close();
          }}
        >
          <DialogHeader className="shrink-0 pr-12">
            <DialogTitle>
              {review ? "Review schedule" : "Add recurring bill"}
            </DialogTitle>
            <DialogDescription>
              {accountName} · {l.accountCurrency}. Confirmation adds planned
              entries to the ledger. No payments are sent.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-3 overflow-y-auto px-6 pb-5 text-sm">
            {!review ? (
              <>
                <label className={field}>
                  Merchant name
                  <Input
                    required
                    maxLength={80}
                    placeholder="Electricity"
                    value={draft.label}
                    onChange={(e) => change({ label: e.target.value })}
                  />
                </label>
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_7rem] gap-3">
                  <label className={field}>
                    Amount per charge
                    <Input
                      required
                      inputMode="decimal"
                      placeholder="0"
                      value={draft.amount}
                      onChange={(e) => change({ amount: e.target.value })}
                    />
                  </label>
                  <div className={field}>
                    Currency
                    <CurrencyPicker
                      label={"Bill currency · " + draft.currency}
                      value={draft.currency}
                      onChange={(currency) => change({ currency, rate: "" })}
                    />
                  </div>
                </div>
                {foreign && (
                  <>
                    <label className={field}>
                      Assumed {l.accountCurrency} per {draft.currency}
                      <Input
                        inputMode="decimal"
                        required={!l.autoRates}
                        placeholder={l.autoRates ? "Automatic" : "Enter rate"}
                        value={draft.rate}
                        onChange={(e) => change({ rate: e.target.value })}
                      />
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {l.autoRates
                        ? "Leave blank to request reference rates after confirmation. Only the currency pair and date go to Frankfurter."
                        : "This manual rate applies to each planned charge. You can edit individual dates and rates later."}
                    </p>
                  </>
                )}
                <div className="grid grid-cols-1 items-end gap-3 min-[360px]:grid-cols-2">
                  <div className={field}>
                    Type
                    <ChoiceSelect
                      label="Bill type"
                      value={draft.kind}
                      items={[
                        { value: "bill", label: "Bill" },
                        { value: "subscription", label: "Subscription" },
                      ]}
                      onChange={(kind) => change({ kind })}
                    />
                  </div>
                  <div className={field}>
                    Frequency
                    <ChoiceSelect
                      label="Frequency"
                      value={draft.interval}
                      items={[
                        { value: "weekly", label: "Weekly" },
                        { value: "fortnightly", label: "Every 2 weeks" },
                        { value: "monthly", label: "Monthly" },
                        { value: "quarterly", label: "Quarterly" },
                        { value: "yearly", label: "Yearly" },
                      ]}
                      onChange={(interval) => change({ interval })}
                    />
                  </div>
                  <label className={field}>
                    First due date
                    <Input
                      nativeInput
                      type="date"
                      min={fx.today}
                      max="2199-12-31"
                      required
                      value={draft.first}
                      onChange={(e) => change({ first: e.target.value })}
                    />
                  </label>
                  <label className={field}>
                    Occurrences
                    <Input
                      nativeInput
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="500"
                      required
                      value={draft.count || ""}
                      onChange={(e) =>
                        change({ count: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
                <p className="text-xs text-muted-foreground">
                  {draft.kind === "bill"
                    ? "Bills are protected commitments."
                    : "You can test skipping a subscription in a scenario."}
                  {draft.interval !== "weekly" &&
                    draft.interval !== "fortnightly" &&
                    " A start on the last day of a month keeps future dates at month-end."}
                </p>
              </>
            ) : (
              entry && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="min-w-0 font-medium wrap-anywhere">
                      {entry.label}
                    </h3>
                    <Badge variant="secondary" className="capitalize">
                      {draft.interval}
                    </Badge>
                  </div>
                  <Kpis
                    items={[
                      {
                        label: "Scheduled charges",
                        value:
                          rows.length +
                          " × " +
                          amountLabel +
                          (amountLabel.includes(entry.currency)
                            ? ""
                            : " " + entry.currency),
                      },
                      {
                        label: "Total in this account",
                        value:
                          settlement === null
                            ? "Rate needed"
                            : formatAmount(
                                settlement * BigInt(rows.length),
                                l.accountCurrency,
                              ),
                        hint: entry.rate
                          ? "1 " +
                            entry.currency +
                            " = " +
                            entry.rate +
                            " " +
                            l.accountCurrency
                          : undefined,
                      },
                    ]}
                  />
                  {settlement === null && (
                    <p className="text-xs text-muted-foreground">
                      Automatic rates requested on confirmation. The forecast
                      waits for every rate.
                    </p>
                  )}
                  <ol
                    aria-label="Scheduled charges"
                    className="divide-y divide-border/60 rounded-lg border px-3 text-sm tabular-nums"
                  >
                    {rows.map((row) => (
                      <li
                        key={row.date}
                        className="flex flex-wrap justify-between gap-2 py-2"
                      >
                        <time dateTime={row.date}>
                          {dateLabel(dayNumber(row.date), true)}
                        </time>
                        <span className="wrap-anywhere">
                          {formatAmount(-row.amount, row.currency)}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )
            )}
            {attempted && duplicates.length > 0 && (
              <div className="space-y-1 text-xs text-warning-foreground">
                <p>
                  Skipped dates with a charge from the same merchant in this
                  currency within three days.
                </p>
                {duplicates.map(({ date, existing }) => (
                  <p key={date} className="wrap-anywhere">
                    {date} · {formatAmount(-existing.amount, existing.currency)}{" "}
                    already listed on {existing.date}
                  </p>
                ))}
              </div>
            )}
            {attempted && error && (
              <p role="alert" className="text-destructive-foreground">
                {error}
              </p>
            )}
          </div>
          <DialogFooter className="shrink-0">
            {review ? (
              <Button variant="outline" onClick={() => setReview(false)}>
                Edit schedule
              </Button>
            ) : (
              <Button variant="ghost-muted" onClick={close}>
                Cancel
              </Button>
            )}
            <Button
              key={String(review)}
              type="submit"
              disabled={review && !!error}
            >
              {review ? "Confirm schedule" : "Preview schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

function Calendar({ rows }: { rows: Transaction[] }) {
  const { l, fx, manage } = useWork();
  const [selection, setSelection] = useState<string>();
  const first = rows.find((row) => row.date >= fx.today) ?? rows.at(-1)!;
  const selected = selection ?? first.date;
  const month = selected.slice(0, 7);
  const charges = new Map<string, number>();
  for (const row of rows)
    charges.set(row.date, (charges.get(row.date) ?? 0) + 1);
  const monthly = rows.filter((row) => row.date.startsWith(month));
  const daily = monthly.filter((row) => row.date === selected);
  return (
    <SettingsSection
      compact
      title="Renewal calendar"
      description="Dots mark planned charges. Select a date to review them."
      headerAction={
        selected !== first.date && (
          <Button
            size="compact"
            variant="outline"
            onClick={() => setSelection(undefined)}
          >
            {first.date >= fx.today ? "Next charge" : "Last charge"}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 p-3 @min-[32rem]:grid-cols-[minmax(16rem,1fr)_minmax(0,1fr)] @min-[32rem]:gap-4">
        <RenewalCalendar
          selected={selected}
          today={fx.today}
          charges={charges}
          onPick={setSelection}
        />
        <div
          aria-live="polite"
          className="min-w-0 space-y-2 border-t border-border/60 pt-3 text-sm wrap-anywhere @min-[32rem]:border-t-0 @min-[32rem]:border-s @min-[32rem]:pt-0 @min-[32rem]:ps-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 pb-1">
            <span className="text-xs text-muted-foreground">
              Month total · {monthly.length}{" "}
              {monthly.length === 1 ? "charge" : "charges"}
            </span>
            <span className="text-base font-medium tabular-nums">
              {cost(monthly, l.accountCurrency)}
            </span>
          </div>
          <time
            dateTime={selected}
            className="block border-t border-dotted border-border pt-2 text-xs text-muted-foreground"
          >
            {dateLabel(dayNumber(selected), true)}
          </time>
          {!daily.length && (
            <p className="text-xs text-muted-foreground">
              No charges on this date.
            </p>
          )}
          <div className="max-h-40 overflow-auto">
            {daily.map((row) => (
              <Button
                key={row.id}
                size="multiline"
                variant="ghost"
                className="w-full gap-2 px-1 text-left text-sm"
                onClick={() => manage(row.id)}
                aria-label={
                  row.label +
                  " " +
                  formatAmount(-row.amount, row.currency) +
                  " · Open charge on " +
                  row.date
                }
              >
                <span className="min-w-0 grow wrap-anywhere">{row.label}</span>
                <span className="min-w-0 text-right wrap-anywhere tabular-nums">
                  {formatAmount(-row.amount, row.currency)}
                </span>
                <ChevronRight className="size-3.5" aria-hidden />
              </Button>
            ))}
          </div>
        </div>
      </div>
    </SettingsSection>
  );
}

export function SubscriptionWatch() {
  const { l, p, edit, manage, fx } = useWork();
  const [schedule, setSchedule] = useState(false);
  const today = fx.today;
  const { planned: renewals, suggestions } = subscriptions(
    l.transactions,
    today,
  );
  const planned = [...renewals, ...scheduledBills(l.transactions)].sort(
    (a, b) => a.date.localeCompare(b.date),
  );
  const skipped = new Set(p.personal?.skipped);
  const included = planned.filter((row) => !skipped.has(row.id));
  const empty = !planned.length && !suggestions.length;
  return (
    <Card
      title="Subscriptions"
      className="@container [&>[data-slot=card-header]]:gap-1"
      actions={
        <>
          <Button
            size="compact"
            variant="outline"
            aria-label="Transactions"
            onClick={() => manage("list")}
          >
            <List />
            <span className="@max-[29rem]:hidden">Transactions</span>
          </Button>
          <Button
            size="compact"
            variant="outline"
            aria-label="Add recurring bill"
            disabled={l.transactions.length >= 500}
            onClick={() => setSchedule(true)}
          >
            <Plus />
            <span>
              Add<span className="@max-[19rem]:hidden"> recurring bill</span>
            </span>
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {schedule && (
          <ScheduleDialog
            key={(l.accountId ?? "primary") + l.accountCurrency}
            close={() => setSchedule(false)}
          />
        )}
        {empty && (
          <Empty size="compact" className="min-h-0 px-2 py-5 md:p-6">
            <EmptyMedia variant="icon">
              <CalendarSync />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No renewals yet</EmptyTitle>
              <EmptyDescription>
                Mark a charge as a subscription or import two months of payments
                to see possible renewals.
              </EmptyDescription>
            </EmptyHeader>
            <Button
              variant="outline"
              size="sm"
              onClick={() => manage("add")}
              disabled={l.transactions.length >= 500}
            >
              <Plus />
              Add transaction
            </Button>
          </Empty>
        )}
        {planned.length > 0 && (
          <>
            <RenewalTotals
              included={included}
              skipped={planned.filter((row) => skipped.has(row.id))}
            />
            {included.length > 0 && (
              <Calendar key={l.accountId ?? "primary"} rows={included} />
            )}
            <SettingsSection
              compact
              title="Planned renewals"
              className="[&>[data-slot=settings-group]]:max-h-96 [&>[data-slot=settings-group]]:overflow-y-auto"
              description="Skipping a subscription affects this scenario only. Bills stay protected."
            >
              {planned.map((row) => {
                const omitted = skipped.has(row.id);
                return (
                  <SettingsRow
                    key={row.id}
                    title={
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 wrap-anywhere">
                          {row.label}
                        </span>
                        {omitted && (
                          <Badge variant="secondary" size="sm">
                            Skipped in this plan
                          </Badge>
                        )}
                      </span>
                    }
                    description={
                      <span className="wrap-anywhere">
                        <time dateTime={row.date}>
                          {dateLabel(dayNumber(row.date), true)}
                        </time>{" "}
                        · {row.currency} · {row.source}
                      </span>
                    }
                    control={
                      <div className="flex w-full flex-wrap items-center gap-2">
                        <span
                          className={
                            "me-auto wrap-anywhere text-sm font-medium tabular-nums" +
                            (omitted
                              ? " text-muted-foreground line-through"
                              : "")
                          }
                        >
                          {formatAmount(-row.amount, row.currency)}
                        </span>
                        <EditCharge row={row} />
                        {row.kind === "bill" ? (
                          <Badge variant="secondary">
                            <LockKeyhole aria-hidden />
                            Protected bill
                          </Badge>
                        ) : (
                          <Button
                            size="xs"
                            variant="outline"
                            aria-label={
                              (omitted ? "Restore " : "Skip ") +
                              row.label +
                              " in this scenario"
                            }
                            onClick={() => {
                              const next = new Set(skipped);
                              if (omitted) next.delete(row.id);
                              else next.add(row.id);
                              edit({
                                personal: { ...p.personal, skipped: [...next] },
                              });
                            }}
                          >
                            {omitted ? (
                              <>
                                <RotateCcw />
                                Restore
                              </>
                            ) : (
                              "Skip"
                            )}
                          </Button>
                        )}
                      </div>
                    }
                  />
                );
              })}
            </SettingsSection>
          </>
        )}
        {suggestions.length > 0 && (
          <SettingsSection
            compact
            title="Possible renewals"
            description="Check the suggested monthly date and price. Confirming adds one planned expense and never schedules a payment."
          >
            <dl className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-3 text-xs">
              <dt className="text-muted-foreground">
                Annual cost at the latest monthly prices
              </dt>
              <dd className="text-sm font-medium tabular-nums">
                {annualRenewalCosts(suggestions)
                  .map(
                    ({ currency, amount }) =>
                      currency + " " + formatAmount(amount, currency),
                  )
                  .join(" · ")}
              </dd>
            </dl>
            {suggestions.map((suggestion) => (
              <ProposedRenewal
                key={[
                  l.accountCurrency,
                  suggestion.date,
                  suggestion.last.id,
                  suggestion.last.date,
                  suggestion.last.amount,
                  suggestion.last.currency,
                  suggestion.last.rate,
                ].join("/")}
                suggestion={suggestion}
                today={today}
              />
            ))}
          </SettingsSection>
        )}
        {l.transactions.length >= 500 && (
          <div role="status" className="text-xs text-muted-foreground">
            The ledger has reached its 500-entry limit.
          </div>
        )}
      </div>
    </Card>
  );
}
