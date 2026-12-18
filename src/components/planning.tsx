/* Selector adapted from Thesys packages/libraries/dashboard/src/components/shared/
 * ViewSwitch/ViewSwitch.tsx @ ddaec48. Metrics and breakdown adapted from T3 Tools Inc.
 * apps/web/src/components/usage/UsagePage.tsx and components/ui/table.tsx
 * @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  CircleHelp,
  ArrowLeftRight,
  CalendarOff,
  Users,
  Target,
  ReceiptText,
  RotateCcw,
} from "lucide-react";
import { amountText, formatAmount, parseAmount } from "@/lib/currencies";
import { forecast, type Posting } from "@/lib/forecast";
import { blocks } from "@/lib/layout-language";
import {
  adjustable,
  defaultPlanningDates,
  inWindow,
  monthFrom,
  planningSchema,
  schedule,
  type Planning,
  type PlanningFocus,
} from "@/lib/planning";
import { dayNumber, isoDay, type Transaction } from "@/lib/transactions";
import { radioKeys } from "@/visuals/charts/ViewSwitch";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { Card } from "@/shell/components/ui/card";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/shell/components/ui/collapsible";
import { Input } from "@/shell/components/ui/input";
import { Switch } from "@/shell/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shell/components/ui/table";
import { useWork } from "./context";
import { PaymentTiming } from "./personal";
import { BalanceComparison } from "@/visuals/charts/BalanceComparison";
import { Badge } from "@/shell/components/ui/badge";
import {
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
} from "@/shell/components/ui/tooltip";
import {
  Empty,
  EmptyMedia,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@/shell/components/ui/empty";

const options: { value: PlanningFocus; label: string }[] = [
  { value: "fx", label: "FX stress" },
  { value: "leave", label: "Unpaid leave" },
  { value: "hiring", label: "Hiring" },
  { value: "savings", label: "Savings goal" },
  { value: "debt", label: "Debt" },
];
const planIcons = {
  fx: ArrowLeftRight,
  leave: CalendarOff,
  hiring: Users,
  savings: Target,
  debt: ReceiptText,
};
const shortLabel = {
  fx: "FX stress",
  leave: "Leave",
  hiring: "Hiring",
  savings: "Savings",
  debt: "Debt",
};
const help = {
  fx: "Change the rate on planned payments by their original ledger dates. Each manual or reference rate stays on the ledger. Settled amounts and transfers stay fixed.",
  leave:
    "Pause planned income and invoices by their original ledger dates, including both days. Bills, transfers and settled payments stay in place.",
  hiring:
    "Enter the full cost per payday, including taxes and benefits. Payroll starts on the first payday and runs through the chosen end date.",
  savings:
    "Set money aside monthly, starting on the first contribution date. It leaves your spendable balance and stays separate from your reserve.",
  debt: "Model an existing balance with monthly payments and interest at APR divided by 12. The last payment settles the remainder. No fees or new loan proceeds are included.",
};

export function PlanningTools() {
  const { p, t, l, edit } = useWork();
  const plan = p.personal?.planning ?? {};
  const focus = plan.focus ?? options.find((o) => plan[o.value])?.value ?? "fx";
  const count = options.filter((o) => plan[o.value]).length;
  const apply = (planning?: Planning) =>
    edit({ personal: { ...p.personal, planning } });
  const choose = (value: PlanningFocus) => {
    if (value !== focus) apply({ ...plan, focus: value });
  };
  const current = plan[focus];
  return (
    <>
      <Card
        className="@container tool min-w-0 bg-card [&>[data-slot=card-content]]:mt-3"
        title="Future plans"
        badge={
          count ? (
            <Badge variant="secondary" size="sm">
              {count} applied
            </Badge>
          ) : undefined
        }
        actions={
          <>
            {count > 0 && (
              <Button size="xs" variant="outline" onClick={() => apply()}>
                <RotateCcw />
                Reset all plans
              </Button>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label="How this plan works"
                    variant="ghost-muted"
                    size="icon-xs"
                  />
                }
              >
                <CircleHelp />
              </TooltipTrigger>
              <TooltipPopup className="max-w-64">{help[focus]}</TooltipPopup>
            </Tooltip>
          </>
        }
      >
        <div
          className="mb-3 grid grid-cols-5 gap-0.5 rounded-xl bg-foreground/5 p-1"
          role="radiogroup"
          aria-label="Plan type"
          onKeyDown={(event) => radioKeys(event, options, focus, choose)}
        >
          {options.map((option) => {
            const Icon = plan[option.value] ? Check : planIcons[option.value];
            return (
              <Button
                key={option.value}
                type="button"
                role="radio"
                aria-label={option.label}
                aria-checked={option.value === focus}
                tabIndex={option.value === focus ? 0 : -1}
                onClick={() => choose(option.value)}
                size="compact"
                variant="ghost-muted"
                className="h-auto min-w-0 gap-1 px-0.5 py-1.5 text-xs font-normal aria-checked:bg-background aria-checked:font-medium aria-checked:text-foreground aria-checked:shadow-xs dark:aria-checked:bg-input/72 @max-[580px]:flex-col @max-[310px]:text-2xs"
              >
                <Icon
                  aria-hidden
                  className={
                    "size-3.5 " +
                    (plan[option.value] ? "text-success-foreground" : "")
                  }
                />
                <span className="@max-[580px]:hidden">{option.label}</span>
                <span className="@min-[580px]:hidden">
                  {shortLabel[option.value]}
                </span>
              </Button>
            );
          })}
        </div>
        <PlanEditor
          key={[
            t.id,
            l.accountId,
            l.accountCurrency,
            l.revision,
            focus,
            ...Object.values(current ?? {}),
          ].join("/")}
          focus={focus}
          plan={plan}
          apply={apply}
        />
      </Card>
      {focus === "hiring" &&
        plan.hiring &&
        !t.code.includes(blocks.collection) && <PaymentTiming />}
    </>
  );
}

function initialDraft(
  plan: Planning,
  focus: PlanningFocus,
  currency: string,
  rows: Transaction[],
  foreign: string[],
) {
  const selected = plan[focus];
  const dates = defaultPlanningDates(rows);
  const start = selected?.start ?? dates.start;
  const last = rows
    .filter(adjustable)
    .map((row) => row.date)
    .sort()
    .at(-1);
  const horizon = monthFrom(start, 11);
  const end =
    selected && "end" in selected
      ? selected.end
      : focus === "hiring" || focus === "savings"
        ? horizon > "2199-12-31"
          ? "2199-12-31"
          : horizon
        : focus === "fx" && last && last > dates.end
          ? last
          : dates.end;
  return {
    start,
    end,
    amount:
      selected && "amount" in selected
        ? amountText(selected.amount, currency)
        : "",
    percent: String(
      ((focus === "fx" ? plan.fx?.bps : plan.debt?.bps) ??
        (focus === "fx" ? -1000 : 0)) / 100,
    ),
    currency: plan.fx?.currency ?? foreign[0] ?? "",
    months: String(plan.debt?.months ?? 12),
    firstPay: plan.hiring?.firstPay ?? start,
    locked: plan.hiring?.locked ?? false,
    frequency: plan.hiring?.frequency ?? "monthly",
  };
}
type Draft = ReturnType<typeof initialDraft>;

function validate(
  draft: Draft,
  focus: PlanningFocus,
  currency: string,
): Planning | string {
  const { start, end, firstPay, frequency, locked } = draft;
  const amount = parseAmount(draft.amount.trim(), currency);
  const rate = /^([+-]?)(\d{1,3})(?:\.(\d{1,2}))?$/.exec(draft.percent.trim());
  const bps = rate
    ? (rate[1] === "-" ? -1 : 1) *
      (Number(rate[2]) * 100 + Number((rate[3] ?? "").padEnd(2, "0")))
    : NaN;
  if (!start || (focus !== "debt" && !end))
    return "Choose a date for each field.";
  if (focus !== "debt" && end < start)
    return "The end date must be on or after the start date.";
  if (focus === "hiring" && (!firstPay || firstPay < start || firstPay > end))
    return "Choose a first payday between the start and end dates.";
  if (focus !== "fx" && focus !== "leave" && (!amount || amount < 0n))
    return draft.amount
      ? "Enter a positive amount in " +
          currency +
          " with the correct number of decimal places."
      : "Enter an amount to preview this plan.";
  if (focus === "fx" && (!rate || bps < -9999 || bps > 10000 || !bps))
    return "Enter a nonzero rate change between −99.99% and 100%.";
  if (focus === "debt" && (!rate || bps < 0 || bps > 10000))
    return "Enter an APR from 0% to 100% with up to two decimal places.";
  if (focus === "debt" && !/^\d{1,3}$/.test(draft.months))
    return "Enter a term from 1 to 600 months.";
  const settings = {
    fx: { start, end, currency: draft.currency, bps },
    leave: { start, end },
    hiring: { start, end, amount, firstPay, frequency, locked },
    savings: { start, end, amount },
    debt: { start, amount, bps, months: Number(draft.months) },
  };
  const result = planningSchema.safeParse({ [focus]: settings[focus] });
  return result.success
    ? result.data
    : "Use valid dates from 1900 to 2199 and a schedule of 1 to 600 payments.";
}

function PlanEditor({
  plan,
  focus,
  apply,
}: {
  plan: Planning;
  focus: PlanningFocus;
  apply: (plan: Planning) => void;
}) {
  const { l, manage } = useWork();
  const currency = l.accountCurrency;
  const foreign = [
    ...new Set(
      l.transactions
        .filter((row) => adjustable(row) && row.currency !== currency)
        .map((row) => row.currency),
    ),
  ].sort();
  if (plan.fx && !foreign.includes(plan.fx.currency))
    foreign.push(plan.fx.currency);
  const defaults = initialDraft(plan, focus, currency, l.transactions, foreign);
  const [draft, setDraft] = useState(defaults);
  const change = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const parsed = validate(draft, focus, currency);
  const proposed =
    typeof parsed === "string" ? null : { ...plan, ...parsed, focus };
  const saved = plan[focus] !== undefined;
  const dirty = JSON.stringify(defaults) !== JSON.stringify(draft);
  const before = { ...plan, [focus]: undefined, focus };
  const field = (
    label: string,
    key: "start" | "end" | "firstPay" | "amount" | "percent" | "months",
  ) => {
    const date = key === "start" || key === "end" || key === "firstPay";
    return (
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        {label}
        <Input
          size="sm"
          aria-label={label}
          value={draft[key]}
          disabled={key === "start" && focus === "hiring" && draft.locked}
          type={date ? "date" : "text"}
          inputMode={
            date
              ? undefined
              : key === "months"
                ? "numeric"
                : key === "percent" && focus === "fx"
                  ? "text"
                  : "decimal"
          }
          min={date ? "1900-01-01" : undefined}
          max={date ? "2199-12-31" : undefined}
          onChange={(event) => {
            const value = event.currentTarget.value;
            change(
              key === "start" && draft.firstPay === draft.start
                ? { start: value, firstPay: value }
                : { [key]: value },
            );
          }}
        />
      </label>
    );
  };
  if (focus === "fx" && !foreign.length)
    return (
      <Empty size="compact" className="min-h-0 py-6">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ArrowLeftRight />
          </EmptyMedia>
          <EmptyTitle>No foreign payments planned</EmptyTitle>
          <EmptyDescription>
            Add a planned payment in another currency to compare exchange rates.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" variant="outline" onClick={() => manage("add")}>
            Add transaction
          </Button>
        </EmptyContent>
      </Empty>
    );
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (proposed) {
          setDraft(
            initialDraft(proposed, focus, currency, l.transactions, foreign),
          );
          apply(proposed);
        }
      }}
    >
      <div className="text-xs leading-relaxed text-muted-foreground">
        {
          {
            fx: "Adjust planned payments by their original dates. Settled amounts stay fixed.",
            leave:
              "Pause planned income for these dates. Bills and transfers stay in place.",
            hiring:
              "Enter the full cost per payday, including taxes and benefits.",
            savings: "Set money aside each month, separate from your reserve.",
            debt: "Monthly payments use APR divided by 12. The last payment clears the balance.",
          }[focus]
        }
      </div>
      <div
        className={
          "grid grid-cols-2 items-end gap-x-3 gap-y-2 @max-[290px]:grid-cols-1 [&_input]:tabular-nums " +
          (focus === "hiring"
            ? "@min-[540px]:grid-cols-3"
            : focus === "debt" || focus === "fx"
              ? "@min-[638px]:grid-cols-4"
              : focus === "savings"
                ? "@min-[480px]:grid-cols-3"
                : "")
        }
      >
        {focus === "fx" && (
          <>
            <div className="flex min-w-0 flex-col gap-1 [&_button]:min-w-0">
              <div className="text-xs text-muted-foreground">
                Foreign currency
              </div>
              <ChoiceSelect
                label="Foreign currency"
                items={foreign.map((value) => ({ label: value, value }))}
                value={draft.currency}
                onChange={(currency) => change({ currency })}
              />
            </div>
            {field("Rate change (%)", "percent")}
          </>
        )}
        {focus === "hiring" &&
          field("Payroll per payday · " + currency, "amount")}
        {focus === "savings" && field("Savings target · " + currency, "amount")}
        {focus === "debt" && (
          <>
            {field("Debt balance · " + currency, "amount")}
            {field("APR (%)", "percent")}
            {field("Term in months", "months")}
          </>
        )}
        {field(
          {
            fx: "From",
            leave: "First unpaid day",
            hiring: "Start date",
            savings: "First contribution",
            debt: "First payment",
          }[focus],
          "start",
        )}
        {focus === "hiring" && (
          <>
            {field("First payday", "firstPay")}
            <div className="flex min-w-0 flex-col gap-1 [&_button]:min-w-0">
              <div className="text-xs text-muted-foreground">Pay frequency</div>
              <ChoiceSelect<Draft["frequency"]>
                label="Pay frequency"
                value={draft.frequency}
                onChange={(frequency) => change({ frequency })}
                items={[
                  { value: "weekly", label: "Weekly" },
                  { value: "biweekly", label: "Every two weeks" },
                  { value: "monthly", label: "Monthly" },
                ]}
              />
            </div>
          </>
        )}
        {focus !== "debt" &&
          field(
            focus === "savings"
              ? "Target date"
              : focus === "leave"
                ? "Last unpaid day"
                : "Through",
            "end",
          )}
      </div>
      {focus === "hiring" && (
        <label className="flex items-center gap-2 text-xs">
          <Switch
            size="sm"
            aria-label="Lock start date"
            checked={draft.locked}
            onCheckedChange={(locked) => change({ locked })}
          />{" "}
          Lock start date
        </label>
      )}
      {proposed ? (
        <Comparison
          plan={proposed}
          before={before}
          focus={focus}
          preview={!saved || dirty}
          change={change}
        />
      ) : (
        <div className="text-xs text-muted-foreground" role="status">
          {typeof parsed === "string" && parsed}
        </div>
      )}
      <div className="sticky bottom-0 z-2 -mb-1 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-card pt-2.5 pb-1 @max-[450px]:[&>button]:text-sm">
        {saved && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => apply(before)}
          >
            Clear plan
          </Button>
        )}
        {dirty && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setDraft(defaults)}
          >
            Discard edits
          </Button>
        )}
        {saved && !dirty ? (
          <Badge variant="success">
            <Check /> Applied to scenario
          </Badge>
        ) : (
          <Button type="submit" size="sm" disabled={!proposed}>
            {saved ? "Update plan" : "Apply to scenario"}
          </Button>
        )}
      </div>
    </form>
  );
}

function Comparison({
  plan,
  before,
  focus,
  preview,
  change,
}: {
  plan: Planning;
  before: Planning;
  focus: PlanningFocus;
  preview: boolean;
  change: (patch: Partial<Draft>) => void;
}) {
  const { l, p, manage } = useWork();
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const simulate = (planning: Planning) =>
    forecast(l, { ...p, personal: { ...p.personal, planning } });
  const base = simulate(before);
  const next = simulate(plan);
  if (base.blocked || next.blocked) {
    const blocked = (base.blocked ?? next.blocked)!;
    return (
      <p className="text-xs text-muted-foreground">
        Enter a rate for{" "}
        <InlineButton onClick={() => manage(blocked.transaction!.id)}>
          {blocked.label}
        </InlineButton>{" "}
        to compare these balances.
      </p>
    );
  }
  const leave = focus === "leave" && plan.leave;
  const extension = leave && isoDay(dayNumber(leave.end) + 7);
  const longer =
    leave &&
    extension &&
    extension <= "2199-12-31" &&
    simulate({ ...plan, leave: { ...leave, end: extension } });
  return (
    <div className="space-y-3 border-t border-border/60 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
        <span className="flex items-center gap-1.5">
          <Badge variant={preview ? "info" : "secondary"}>
            {preview ? "Preview" : "Applied"}
          </Badge>
          {options.some(({ value }) => before[value]) && (
            <span className="text-muted-foreground">Other plans included</span>
          )}
        </span>
        <span className="flex items-center gap-1.5 tabular-nums">
          <span className="text-muted-foreground">
            {leave ? "Savings needed" : "Reserve shortfall"}
          </span>
          <span
            className={next.gap ? "bad font-medium" : "text-muted-foreground"}
          >
            {money(next.gap)}
          </span>
        </span>
      </div>
      <div aria-live="polite">
        <BalanceComparison
          before={base}
          after={next}
          beforeLabel="Without this plan"
          afterLabel="With this plan"
          currency={l.accountCurrency}
          reserve={l.reserve}
        />
      </div>
      {leave && (
        <div className="space-y-1 text-xs text-muted-foreground">
          <div>
            Income paused ·{" "}
            <strong className="text-foreground">
              {money(base.final - next.final)}
            </strong>
            . Savings cover the largest shortfall across all dates
            {base.gap > 0n &&
              ", including " +
                money(base.gap) +
                " already needed without leave"}
            .
          </div>
          {longer && !longer.blocked && extension && (
            <div>
              Through {extension}, you would need {money(longer.gap)} in
              savings.{" "}
              <InlineButton onClick={() => change({ end: extension })}>
                Try one more week
              </InlineButton>
            </div>
          )}
        </div>
      )}
      {focus === "fx" && plan.fx && (
        <FxBreakdown
          fx={plan.fx}
          original={base.series}
          proposed={next.series}
        />
      )}
      {focus !== "leave" && focus !== "fx" && (
        <Schedule plan={plan} item={focus} />
      )}
    </div>
  );
}

// Forecast deltas already reflect skipped renewals, paused income, and
// separate rounding on the two legs of a conditional invoice split.
function FxBreakdown({
  fx,
  original,
  proposed,
}: {
  fx: NonNullable<Planning["fx"]>;
  original: Posting[];
  proposed: Posting[];
}) {
  const { l } = useWork();
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const base = new Map(original.map((p) => [p.id, p]));
  const rows = proposed.filter(
    (p) =>
      p.transaction &&
      p.currency !== l.accountCurrency &&
      adjustable(p.transaction) &&
      inWindow(p.transaction.date, fx) &&
      p.amount !== 0n,
  );
  const totals = new Map<
    string,
    { income: bigint; cost: bigint; change: bigint }
  >();
  for (const row of rows) {
    const total = totals.get(row.currency) ?? {
      income: 0n,
      cost: 0n,
      change: 0n,
    };
    if (row.delta > 0n) total.income += row.delta;
    else total.cost -= row.delta;
    total.change += row.delta - base.get(row.id)!.delta;
    totals.set(row.currency, total);
  }
  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      {!totals.has(fx.currency) && (
        <p>No planned {fx.currency} payments in this date range.</p>
      )}
      {rows.length > 0 && (
        <>
          <Table
            aria-label="Planned foreign payments"
            className="tabular-nums @max-[480px]:[&_td]:px-1 @max-[480px]:[&_th]:px-1"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Currency</TableHead>
                <TableHead className="text-right">Income</TableHead>
                <TableHead className="text-right">Expenses</TableHead>
                <TableHead className="text-right">Net change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...totals].map(([code, total]) => (
                <TableRow key={code} className="text-right">
                  <TableCell className="text-left text-foreground">
                    {code}
                  </TableCell>
                  <TableCell>{money(total.income)}</TableCell>
                  <TableCell>{money(total.cost)}</TableCell>
                  <TableCell className="font-medium text-foreground">
                    {money(total.change)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Collapsible>
            <CollapsibleTrigger
              type="button"
              className="group/rates flex w-full items-center gap-1 rounded-md py-1 text-left text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronDown className="size-3.5 group-aria-expanded/rates:rotate-180" />
              Rate assumptions · {l.accountCurrency} per foreign unit
            </CollapsibleTrigger>
            <CollapsiblePanel animate={false}>
              <ul
                tabIndex={0}
                aria-label="Original and scenario rates"
                className="mt-2 max-h-48 space-y-2 overflow-y-auto focus-visible:outline-ring"
              >
                {rows.map((row) => {
                  const original = base.get(row.id)!.transaction!;
                  return (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-1 py-1 wrap-anywhere"
                    >
                      <span className="flex flex-col gap-0.5">
                        <span className="text-foreground">{row.label}</span>
                        {original.date} · {original.quote?.source ?? "Manual"}
                      </span>
                      <span className="tabular-nums">
                        {row.currency} {original.rate} → {row.transaction!.rate}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </CollapsiblePanel>
          </Collapsible>
        </>
      )}
    </div>
  );
}

function Schedule({
  plan,
  item,
}: {
  plan: Planning;
  item: "hiring" | "savings" | "debt";
}) {
  const { l } = useWork();
  const money = (amount: bigint) => formatAmount(amount, l.accountCurrency);
  const rows = schedule(plan, item);
  const total = rows.reduce((sum, row) => sum + row.payment, 0n);
  const debt = item === "debt";
  const label = {
    hiring: "Payroll",
    savings: "Contributions",
    debt: "Payments",
  }[item];
  return (
    <Collapsible className="text-xs">
      <CollapsibleTrigger
        type="button"
        className="group/schedule flex w-full items-center gap-1.5 rounded-md py-1.5 text-left tabular-nums outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown className="size-4 shrink-0 group-aria-expanded/schedule:rotate-180" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-medium">
            {label} · {rows.length}
          </span>
          <span className="text-muted-foreground wrap-anywhere">
            {money(total)}
            {debt
              ? " incl. " + money(total - plan.debt!.amount) + " interest"
              : " total"}
          </span>
        </span>
        <span className="shrink-0 text-muted-foreground group-hover/schedule:underline">
          <span className="group-aria-expanded/schedule:hidden">
            View schedule
          </span>
          <span className="hidden group-aria-expanded/schedule:inline">
            Hide schedule
          </span>
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel animate={false}>
        <div
          tabIndex={0}
          role="region"
          aria-label={label + " by date"}
          className="mt-1 max-h-64 overflow-y-auto focus-visible:outline-ring"
        >
          <Table
            aria-label={label + " schedule"}
            className="tabular-nums @max-[480px]:[&_td]:px-1 @max-[480px]:[&_th]:px-1"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                {debt && (
                  <>
                    <TableHead className="text-right @max-[480px]:hidden">
                      Interest
                    </TableHead>
                    <TableHead className="text-right @max-[480px]:hidden">
                      Principal
                    </TableHead>
                  </>
                )}
                {item !== "hiring" && (
                  <TableHead className="text-right">Remaining</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.date}
                  className="text-right text-muted-foreground"
                >
                  <TableCell className="text-left">{row.date}</TableCell>
                  <TableCell className="text-foreground">
                    {money(row.payment)}
                    {row.interest !== undefined && (
                      <span className="block text-muted-foreground @min-[480px]:hidden">
                        Interest {money(row.interest)}
                        <br />
                        Principal {money(row.payment - row.interest)}
                      </span>
                    )}
                  </TableCell>
                  {row.interest !== undefined && (
                    <>
                      <TableCell className="@max-[480px]:hidden">
                        {money(row.interest)}
                      </TableCell>
                      <TableCell className="@max-[480px]:hidden">
                        {money(row.payment - row.interest)}
                      </TableCell>
                    </>
                  )}
                  {row.remaining !== undefined && (
                    <TableCell>{money(row.remaining)}</TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
