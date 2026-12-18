/* Modified tremorlabs/tremor src/components/BarList/BarList.tsx v1.0.0 @ ca4d588
 * for exact month totals, inline deltas, filters and reduced motion.
 * Apache-2.0, see LICENSE.summaries. Also adapted from Thesys packages/libraries/dashboard/src/components/
 * shared/{RankedList,SortToggle,DeltaBadge} @ ddaec48. T3 Tools Inc. usage/{UsageShareBar,UsagePage},
 * settings and dialogs @ 0cf50e1. MIT, see LICENSE.visuals and LICENSE.shell. */
"use client";
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  List,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { formatAmount } from "@/lib/currencies";
import {
  merchantKey,
  spendingReport,
  type CategoryRule,
  type SpendingFilter,
} from "@/lib/spending";
import { dateLabel, dayNumber, type Transaction } from "@/lib/transactions";
import { UsageShareBar } from "@/shell/components/usage/UsageShareBar";
import { SettingsSection } from "@/shell/components/settings/settingsLayout";
import { Button, InlineButton } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { Badge } from "@/shell/components/ui/badge";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import { Card } from "@/shell/components/ui/card";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Input } from "@/shell/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shell/components/ui/table";
import { useWork } from "./context";
import { Kpis } from "@/visuals/charts/Kpis";
import { ratio } from "@/visuals/dashboard/shared";

type Report = ReturnType<typeof spendingReport>;
type RuleDraft = CategoryRule & { original?: CategoryRule };

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthName = (month: string) =>
  monthFormat.format(new Date(month + "-01"));
const countText = (count: number) =>
  count + (count === 1 ? " charge" : " charges");
const money = (amount: bigint | null, currency: string) =>
  amount === null ? "Rate needed" : formatAmount(amount, currency);
function native(amount: bigint, currency: string) {
  const text = formatAmount(amount, currency);
  return text.includes(currency) ? text : text + " " + currency;
}

function MonthlyTrend({
  report,
  select,
}: {
  report: Report;
  select: (month?: string) => void;
}) {
  const {
    l: { accountCurrency },
  } = useWork();
  const [newestFirst, setNewestFirst] = useState(true);
  const months = newestFirst ? [...report.months].reverse() : report.months;
  const max = months.reduce(
    (peak, { total }) => (total !== null && total > peak ? total : peak),
    0n,
  );
  return (
    <section>
      <div className="flex min-h-7 items-center gap-2">
        <h3 className="mr-auto text-sm font-medium">Monthly spending</h3>
        {report.month && (
          <Button size="compact" variant="outline" onClick={() => select()}>
            All months
          </Button>
        )}
        {months.length > 1 && (
          <ActionButton
            size="icon-xs"
            aria-label={
              newestFirst
                ? "Newest first. Switch to oldest first"
                : "Oldest first. Switch to newest first"
            }
            onClick={() => setNewestFirst(!newestFirst)}
          >
            {newestFirst ? <ArrowDown /> : <ArrowUp />}
          </ActionButton>
        )}
      </div>
      <ol className="mt-1 grid max-h-56 grid-cols-[minmax(4rem,1fr)_fit-content(26%)_fit-content(30%)] gap-x-2 gap-y-1 overflow-auto">
        {months.map(({ month, total, delta }) => (
          <li key={month} className="col-span-full grid grid-cols-subgrid">
            <Button
              className="group col-span-full grid w-full grid-cols-subgrid items-center gap-2 px-0 py-0 text-left text-xs tabular-nums sm:text-xs pointer-coarse:min-h-11"
              size="multiline"
              variant="ghost"
              aria-pressed={month === report.month}
              onClick={() => select(month === report.month ? undefined : month)}
            >
              <span className="relative flex h-8 items-center rounded-md group-aria-pressed:ring-1 group-aria-pressed:ring-info group-aria-pressed:ring-inset">
                {total !== null && total > 0n && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 start-0 min-w-px rounded-md bg-info/25 group-hover:bg-info/35 motion-safe:transition-[width,background-color] motion-safe:duration-200"
                    style={{
                      width: ratio(total, max) * 100 + "%",
                      opacity: total === max ? 1 : 0.65,
                    }}
                  />
                )}
                <span className="relative ps-2 font-normal whitespace-nowrap">
                  {monthName(month)}
                </span>
              </span>
              <span className="text-right wrap-anywhere">
                {delta !== null && (
                  <Badge
                    variant={delta < 0n ? "success" : "secondary"}
                    className="max-w-full h-auto whitespace-normal text-xs font-medium"
                  >
                    <span className="sr-only">Change from previous month </span>
                    {delta === 0n
                      ? "Unchanged"
                      : (delta > 0n ? "+" : "") +
                        formatAmount(delta, accountCurrency)}
                  </Badge>
                )}
              </span>
              <span className="text-right wrap-anywhere">
                {money(total, accountCurrency)}
              </span>
            </Button>
          </li>
        ))}
      </ol>
      {months.length > 1 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Select a month to filter. Changes compare adjacent months with
          charges.
        </p>
      )}
    </section>
  );
}

function RuleEditor({
  draft,
  matches,
  close,
}: {
  draft: RuleDraft;
  matches: Report["matches"];
  close: () => void;
}) {
  const { l, setLedger, accountName, notify } = useWork();
  const rules = l.categoryRules ?? [];
  const [merchant, setMerchant] = useState(draft.merchant);
  const [category, setCategory] = useState(draft.category);
  const key = merchantKey(merchant);
  const duplicate = rules.some(
    (rule) => rule !== draft.original && merchantKey(rule.merchant) === key,
  );
  const full = !draft.original && rules.length >= 100;
  const valid = !!key && !!category.trim() && !duplicate && !full;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="max-w-md overflow-y-auto">
        <DialogHeader className="pr-12">
          <DialogTitle>
            {draft.original ? "Edit category rule" : "Add category rule"}
          </DialogTitle>
          <DialogDescription>
            Match the full merchant name in {accountName}, ignoring
            capitalization and extra spaces. This also applies to future
            charges.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid) return;
            const next = {
              merchant: merchant.trim(),
              category: category.trim(),
            };
            setLedger({
              categoryRules: draft.original
                ? rules.map((rule) => (rule === draft.original ? next : rule))
                : [...rules, next],
            });
            notify({ success: "Category rule saved." });
            close();
          }}
        >
          <div className="grid gap-3 px-6 pb-5 text-sm">
            <label className="grid gap-1.5">
              Merchant name
              <Input
                required
                maxLength={80}
                value={merchant}
                placeholder="Merchant as shown on the statement"
                onChange={(event) => setMerchant(event.target.value)}
                aria-invalid={duplicate}
              />
            </label>
            <label className="grid gap-1.5">
              Category
              <Input
                required
                maxLength={40}
                value={category}
                placeholder="Groceries"
                onChange={(event) => setCategory(event.target.value)}
              />
            </label>
            <p role="status" className="text-xs text-muted-foreground">
              {full
                ? "You’ve reached the limit of 100 rules for this account."
                : duplicate
                  ? "A rule already exists for this merchant. Edit the saved rule instead."
                  : "Matches " +
                    countText(matches.get(key) ?? 0) +
                    " in this account."}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost-muted" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid}>
              Save rule
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

function MerchantRows({
  report,
  edit,
}: {
  report: Report;
  edit: (draft: RuleDraft) => void;
}) {
  const { l, manage } = useWork();
  const [open, setOpen] = useState("");
  const peak = report.merchants[0]?.total ?? 0n;
  const compare =
    report.merchants.length > 1 && report.total !== null && peak > 0n;
  const source = (entry: Transaction) => (
    <Button
      key={entry.id}
      size="multiline"
      variant="ghost-muted"
      onClick={() => manage(entry.id)}
      className="w-full justify-between gap-2 px-1 text-left text-xs sm:text-xs"
    >
      <span>
        {dateLabel(dayNumber(entry.date), true)} · {entry.status}
      </span>
      <span className="text-right wrap-anywhere">
        {native(-entry.amount, entry.currency)}
      </span>
      <Pencil aria-hidden className="size-3" />
    </Button>
  );
  return (
    <div className="rounded-xl border border-border/60 [&>[data-slot=table-container]]:max-h-80 [&>[data-slot=table-container]]:rounded-xl">
      <Table
        aria-label="Spending by merchant"
        className="table-fixed tabular-nums [&_th]:h-8 [&_th]:font-normal [&_th]:text-muted-foreground [&_td]:px-3 [&_th]:px-3"
      >
        <TableHeader className="sticky top-0 z-1 bg-card">
          <TableRow>
            <TableHead scope="col">Merchant</TableHead>
            <TableHead
              scope="col"
              className="hidden text-right @min-[28rem]:table-cell"
            >
              Original amount
            </TableHead>
            <TableHead
              scope="col"
              className="w-[40%] text-right @min-[28rem]:w-[26%]"
            >
              {l.accountCurrency}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.merchants.map((item) => {
            const original = l.categoryRules?.find(
              (rule) => merchantKey(rule.merchant) === item.key,
            );
            const amounts = item.native.map(({ amount, currency }) => (
              <div key={currency}>{native(amount, currency)}</div>
            ));
            return [
              <TableRow
                key={item.key}
                className="has-focus-visible:bg-muted/50"
              >
                <TableCell className="whitespace-normal wrap-anywhere">
                  <InlineButton
                    aria-expanded={open === item.key}
                    className="group min-h-6 max-w-full gap-1 text-sm [--inline-button-text-align:left] [--inline-button-white-space:normal]"
                    onClick={() => setOpen(open === item.key ? "" : item.key)}
                  >
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground group-aria-expanded:rotate-90"
                    />
                    <span>
                      {item.label}{" "}
                      <span className="whitespace-nowrap text-xs font-normal text-muted-foreground">
                        · {countText(item.entries.length)}
                      </span>
                    </span>
                  </InlineButton>
                  <div>
                    <InlineButton
                      tone="muted"
                      aria-label={item.category + " · Categorize " + item.label}
                      onClick={() =>
                        edit(
                          original
                            ? { ...original, original }
                            : { merchant: item.label, category: "" },
                        )
                      }
                      className="group/category min-h-6 max-w-full gap-1 text-xs font-normal [--inline-button-text-align:left] [--inline-button-white-space:normal]"
                    >
                      <Tag aria-hidden className="size-3.5 shrink-0" />
                      {item.category}
                      <Pencil
                        aria-hidden
                        className="size-3 shrink-0 opacity-0 group-hover/category:opacity-100 group-focus-visible/category:opacity-100"
                      />
                    </InlineButton>
                  </div>
                </TableCell>
                <TableCell className="hidden text-right whitespace-normal wrap-anywhere @min-[28rem]:table-cell">
                  {amounts}
                </TableCell>
                <TableCell className="text-right font-medium whitespace-normal wrap-anywhere">
                  {money(item.total, l.accountCurrency)}
                  {compare && item.total !== null && (
                    <div
                      aria-hidden
                      className="mt-1 ms-auto h-0.5 max-w-28 rounded-full bg-foreground/10"
                    >
                      <div
                        className="h-full rounded-full bg-info-foreground motion-safe:transition-[width] motion-safe:duration-200"
                        style={{
                          width: ratio(item.total, peak) * 100 + "%",
                          opacity: item.total === peak ? 1 : 0.55,
                        }}
                      />
                    </div>
                  )}
                  <div className="font-normal text-muted-foreground @min-[28rem]:hidden">
                    {amounts}
                  </div>
                </TableCell>
              </TableRow>,
              open === item.key && (
                <TableRow key={"entries-" + item.key}>
                  <TableCell
                    colSpan={3}
                    className="bg-muted/40 whitespace-normal"
                  >
                    {item.entries.map(source)}
                  </TableCell>
                </TableRow>
              ),
            ];
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function AccountSpending() {
  const { l, p, manage, setLedger, notify } = useWork();
  const rules = l.categoryRules ?? [];
  const [filter, setFilter] = useState<SpendingFilter>({});
  const [draft, setDraft] = useState<RuleDraft>();
  const report = spendingReport(l, { ...filter, skipped: p.personal?.skipped });
  const format = (total: bigint | null) => money(total, l.accountCurrency);
  return (
    <Card
      title="Spending analysis"
      badge={l.accountCurrency}
      className="@container"
      actions={
        <Button
          size="compact"
          variant="outline"
          aria-label="Transactions"
          onClick={() => manage("list")}
        >
          <List />
          <span className="@max-[24rem]:hidden">Transactions</span>
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <ChoiceSelect
            compact
            label="Spending type"
            value={filter.kind ?? "all"}
            onChange={(kind) =>
              setFilter({ ...filter, kind, month: undefined })
            }
            items={[
              { value: "all", label: "All charges" },
              { value: "subscription", label: "Subscriptions" },
              { value: "bill", label: "Bills" },
              { value: "expense", label: "Other expenses" },
            ]}
          />
          <ChoiceSelect
            compact
            label="Spending status"
            value={filter.status ?? "all"}
            onChange={(status) =>
              setFilter({ ...filter, status, month: undefined })
            }
            items={[
              { value: "all", label: "All statuses" },
              { value: "settled", label: "Settled" },
              { value: "planned", label: "Planned" },
            ]}
          />
          {report.rows.length > 0 && (
            <span className="ms-auto text-xs text-muted-foreground tabular-nums">
              {countText(report.rows.length)}
            </span>
          )}
        </div>
        {report.rows.length > 0 ? (
          <>
            <Kpis
              className="decision-dashboard-kv"
              items={[
                {
                  label: report.month ? monthName(report.month) : "All months",
                  value: format(report.total),
                },
                { label: "Settled", value: format(report.settled) },
                { label: "Planned", value: format(report.planned) },
              ]}
            />
            <div className="border-y border-border/60 py-3">
              <MonthlyTrend
                report={report}
                select={(month) => setFilter({ ...filter, month })}
              />
            </div>
            <div className="grid min-w-0 gap-x-8 gap-y-4 @min-[31rem]:grid-cols-2">
              <UsageShareBar
                label="Spending by category"
                segments={report.categories}
                format={format}
              />
              <div>
                <h3 className="text-sm font-medium">Original currencies</h3>
                <dl className="mt-2 max-h-40 space-y-1 overflow-auto text-xs tabular-nums">
                  {report.currencies.map((item) => (
                    <div
                      key={item.currency}
                      className="flex flex-wrap items-baseline justify-between gap-x-2 wrap-anywhere"
                    >
                      <dt className="text-muted-foreground">
                        {native(item.amount, item.currency)}
                      </dt>
                      <dd>
                        {format(item.total)} · {l.accountCurrency}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Spending by merchant</h3>
              <MerchantRows report={report} edit={setDraft} />
              <p className="text-xs text-muted-foreground">
                Excludes transfers, skipped renewals and hypothetical purchases.
              </p>
            </div>
          </>
        ) : (
          <div className="text-sm text-muted-foreground">
            {report.matches.size
              ? "No charges match this selection."
              : "Add an expense or import a statement to see spending trends."}
            <div className="mt-2 flex flex-wrap gap-2">
              {report.matches.size ? (
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() => setFilter({})}
                >
                  Clear filters
                </Button>
              ) : (
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() => manage("import")}
                >
                  Import statement
                </Button>
              )}
            </div>
          </div>
        )}
        <SettingsSection
          compact
          variant={rules.length ? "grouped" : "plain"}
          title="Category rules"
          description="Rules apply to existing and future charges in this account. Source transactions stay unchanged."
          headerAction={
            <Button
              size="compact"
              variant="outline"
              onClick={() => setDraft({ merchant: "", category: "" })}
            >
              <Plus />
              Add rule
            </Button>
          }
        >
          <div className="max-h-60 divide-y overflow-auto">
            {rules.map((rule) => {
              const key = merchantKey(rule.merchant);
              return (
                <div key={key} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 grow text-sm wrap-anywhere">
                    <div>
                      {rule.merchant} → {rule.category}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {countText(report.matches.get(key) ?? 0)}
                    </div>
                  </div>
                  <Button
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label={"Edit rule for " + rule.merchant}
                    onClick={() => setDraft({ ...rule, original: rule })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost-destructive"
                    aria-label={"Delete rule for " + rule.merchant}
                    onClick={() => {
                      setLedger({
                        categoryRules: rules.filter((item) => item !== rule),
                      });
                      notify({ success: "Category rule removed." });
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          </div>
        </SettingsSection>
        {draft && (
          <RuleEditor
            draft={draft}
            matches={report.matches}
            close={() => setDraft(undefined)}
          />
        )}
      </div>
    </Card>
  );
}

export function SpendingInsights() {
  const { l } = useWork();
  return <AccountSpending key={l.accountId ?? "primary"} />;
}
