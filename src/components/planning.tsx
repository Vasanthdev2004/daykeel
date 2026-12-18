/* Selector adapted from Thesys packages/libraries/dashboard/src/components/shared/
 * ViewSwitch/ViewSwitch.tsx @ ddaec48. Metrics and breakdown adapted from T3 Tools Inc.
 * apps/web/src/components/usage/UsagePage.tsx and components/ui/table.tsx
 * @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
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
import { Metric, PaymentTiming } from "./personal";

const options: { value: PlanningFocus; label: string }[] = [
  { value: "fx", label: "FX stress" },
  { value: "leave", label: "Unpaid leave" },
  { value: "hiring", label: "Hiring" },
  { value: "savings", label: "Savings goal" },
  { value: "debt", label: "Debt" },
];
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
        className="@container tool min-w-0"
        title="Future plans"
        badge={count ? count + " applied" : "Scenario"}
        actions={
          count > 0 && (
            <Button size="xs" variant="ghost-muted" onClick={() => apply()}>
              Reset all plans
            </Button>
          )
        }
      >
        <div
          className="decision-dashboard-segmented decision-dashboard-segmented-sm mb-4 flex flex-wrap gap-1 rounded-xl bg-foreground/5 p-1"
          role="radiogroup"
          aria-label="Plan type"
          onKeyDown={(event) => radioKeys(event, options, focus, choose)}
        >
          {options.map((option) => (
            <Button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={option.value === focus}
              tabIndex={option.value === focus ? 0 : -1}
              onClick={() => choose(option.value)}
              size="compact"
              variant="ghost-muted"
              className="grow aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-xs dark:aria-checked:bg-input/72"
            >
              {plan[option.value] && (
                <Check aria-hidden className="size-3 text-success-foreground" />
              )}
              {option.label}
            </Button>
          ))}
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
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        Add a planned foreign payment to test exchange rates.
        <Button size="sm" variant="outline" onClick={() => manage("add")}>
          Add transaction
        </Button>
      </div>
    );
  return (
    <form
      className="space-y-4"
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
      <div className="text-sm leading-relaxed text-muted-foreground">
        {help[focus]}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-end gap-3">
        {focus === "fx" && (
          <>
            <div className="space-y-1">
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
            <div className="space-y-1">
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
        <p className="text-xs text-muted-foreground" role="status">
          {typeof parsed === "string" && parsed}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={!proposed || (saved && !dirty)}
        >
          {saved
            ? dirty
              ? "Update plan"
              : "Applied to scenario"
            : "Apply to scenario"}
        </Button>
        {dirty && (
          <Button
            size="sm"
            variant="ghost-muted"
            onClick={() => setDraft(defaults)}
          >
            Discard edits
          </Button>
        )}
        {saved && (
          <Button size="sm" variant="outline" onClick={() => apply(before)}>
            Clear plan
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
      <div className="text-sm font-medium">
        {preview ? "Preview" : "Applied"} · Closing balance
        {options.some(({ value }) => before[value]) && (
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            Other plans stay in place
          </span>
        )}
      </div>
      <dl
        className="grid grid-cols-2 gap-x-4 gap-y-2 @min-[520px]:grid-cols-4"
        aria-live="polite"
      >
        <Metric label="Without this plan" value={money(base.final)} />
        <Metric label="With this plan" value={money(next.final)} />
        <Metric label="Lowest balance" value={money(next.lowest.balance)} />
        <Metric
          label={leave ? "Savings needed" : "Reserve shortfall"}
          value={money(next.gap)}
        />
      </dl>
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
          <Table aria-label="Planned foreign payments" className="tabular-nums">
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
          <details>
            <summary className="cursor-pointer text-foreground">
              Rate assumptions · {l.accountCurrency} per foreign unit
            </summary>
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
                    className="flex flex-wrap justify-between gap-1 wrap-anywhere"
                  >
                    <span>
                      {original.date} · {row.label} ·{" "}
                      {original.quote?.source ?? "Manual"}
                    </span>
                    <span className="tabular-nums">
                      {row.currency} {original.rate} → {row.transaction!.rate}
                    </span>
                  </li>
                );
              })}
            </ul>
          </details>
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
      <CollapsibleTrigger className="group flex items-center gap-1 text-left leading-relaxed wrap-anywhere">
        <ChevronDown className="size-4 shrink-0 group-data-open:rotate-180" />
        <span>
          {label} · {rows.length} · {money(total)} total
          {debt &&
            " including " + money(total - plan.debt!.amount) + " interest"}{" "}
          · View schedule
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
