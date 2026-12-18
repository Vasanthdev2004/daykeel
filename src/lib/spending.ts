import { parseAmount } from "./currencies";
import type { Ledger } from "./ledger";
import { decimal } from "./money";
import { subscriptionCost } from "./recurring";
import {
  dateSchema,
  dayNumber,
  isoDay,
  transactionSchema,
  type Transaction,
} from "./transactions";

export type CategoryRule = NonNullable<Ledger["categoryRules"]>[number];

// Match the entire merchant label, using the same normalization as renewals.
export function merchantKey(label: string) {
  return label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

function charge(row: Transaction) {
  return row.amount < 0n && !row.transferId && !row.transferCandidate;
}

function categories(rules: CategoryRule[] = []) {
  const names = new Map(
    rules.map((rule) => [merchantKey(rule.merchant), rule.category]),
  );
  return (row: Transaction) =>
    names.get(merchantKey(row.label)) ?? "Uncategorized";
}

export function spendingKey(
  rows: Transaction[],
  categoryRules?: CategoryRule[],
) {
  const category = categories(categoryRules);
  return JSON.stringify(
    rows
      .filter(charge)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((row) => [
        row.id,
        row.date,
        row.label,
        row.kind,
        row.status,
        row.currency,
        String(row.amount),
        row.settlement?.toString() ?? row.rate,
        category(row),
      ]),
  );
}

function groupBy(rows: Transaction[], key: (row: Transaction) => string) {
  const groups = new Map<string, Transaction[]>();
  for (const row of rows) {
    const name = key(row);
    const group = groups.get(name) ?? [];
    group.push(row);
    groups.set(name, group);
  }
  return Array.from(groups);
}

function byCost(a: { total: bigint | null }, b: { total: bigint | null }) {
  const left = a.total ?? -1n;
  const right = b.total ?? -1n;
  return left > right ? -1 : left < right ? 1 : 0;
}

export type SpendingFilter = {
  kind?: "subscription" | "bill" | "expense" | "all";
  status?: Transaction["status"] | "all";
  skipped?: string[];
  month?: string;
};

// Group only actual ledger debits. No synthetic purchases, transfers or receipts.
// Preserve null in every affected group so unresolved rates never look like zero.
export function spendingReport(ledger: Ledger, filter: SpendingFilter = {}) {
  const category = categories(ledger.categoryRules);
  const total = (rows: Transaction[]) =>
    subscriptionCost(rows, ledger.accountCurrency);
  const nativeTotals = (rows: Transaction[]) =>
    groupBy(rows, (row) => row.currency)
      .map(([currency, entries]) => ({
        currency,
        amount: entries.reduce((sum, row) => sum - row.amount, 0n),
        total: total(entries),
      }))
      .sort(byCost);
  const skipped = new Set(filter.skipped);
  const charges = ledger.transactions.filter(charge);
  const matches = new Map(
    groupBy(charges, (row) => merchantKey(row.label)).map(([key, entries]) => [
      key,
      entries.length,
    ]),
  );
  const filtered = charges
    .filter(
      (row) =>
        (!filter.kind || filter.kind === "all" || row.kind === filter.kind) &&
        (!filter.status ||
          filter.status === "all" ||
          row.status === filter.status) &&
        !(
          row.kind === "subscription" &&
          row.status === "planned" &&
          skipped.has(row.id)
        ),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const months = groupBy(filtered, (row) => row.date.slice(0, 7))
    .map(([month, entries]) => ({ month, total: total(entries), entries }))
    .map((item, i, months) => {
      const previous = months[i - 1];
      const lastMonth = isoDay(dayNumber(item.month + "-01") - 1).slice(0, 7);
      // Missing months and absent quotes are unknowns, never a zero baseline.
      const delta =
        item.total !== null &&
        previous?.month === lastMonth &&
        previous.total !== null
          ? item.total - previous.total
          : null;
      return { ...item, delta };
    });
  const selected = months.find((item) => item.month === filter.month);
  const rows = selected?.entries ?? filtered;
  return {
    months,
    month: selected?.month,
    matches,
    rows,
    total: total(rows),
    settled: total(rows.filter((row) => row.status === "settled")),
    planned: total(rows.filter((row) => row.status === "planned")),
    currencies: nativeTotals(rows),
    categories: groupBy(rows, category)
      .map(([label, entries]) => ({
        label,
        total: total(entries),
      }))
      .sort(byCost),
    merchants: groupBy(rows, (row) => merchantKey(row.label))
      .map(([key, entries]) => ({
        key,
        label: entries[0].label,
        category: category(entries[0]),
        entries,
        native: nativeTotals(entries),
        total: total(entries),
      }))
      .sort(byCost),
  };
}

export type BillDraft = {
  label: string;
  kind: "bill" | "subscription";
  first: string;
  interval: "weekly" | "fortnightly" | "monthly" | "quarterly" | "yearly";
  count: number;
  amount: string;
  currency: string;
  rate: string;
};

function dueDate({ first, interval }: BillDraft, index: number) {
  if (interval === "weekly" || interval === "fortnightly")
    return isoDay(dayNumber(first) + index * (interval === "weekly" ? 7 : 14));
  // Reapply the original day each time. A start at month-end stays at month-end.
  const [year, month, day] = first.split("-").map(Number);
  const step = { monthly: 1, quarterly: 3, yearly: 12 }[interval];
  const lastDay = new Date(Date.UTC(year, month + index * step, 0));
  if (new Date(Date.UTC(year, month, 0)).getUTCDate() !== day)
    lastDay.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return lastDay.toISOString().slice(0, 10);
}

const billPrefix = "Recurring bill · ";
const subscriptionPrefix = "Recurring subscription · ";

export function scheduledBills(rows: Transaction[]) {
  return rows.filter(
    (row) =>
      charge(row) &&
      row.kind === "bill" &&
      row.status === "planned" &&
      (row.source.startsWith(billPrefix) ||
        row.source.startsWith(subscriptionPrefix)),
  );
}

export type BillPreview = {
  error?: string;
  rows: Omit<Transaction, "id">[];
  duplicates: { date: string; existing: Transaction }[];
};

// A preview has no transaction IDs. Allocate them only on explicit confirmation.
export function previewBills(
  ledger: Ledger,
  draft: BillDraft,
  today: string,
): BillPreview {
  const result: BillPreview = { rows: [], duplicates: [] };
  const fail = (error: string) => ({ ...result, error, rows: [] });
  const { first, count, kind, currency, interval } = draft;
  const label = draft.label.trim();
  const amount = parseAmount(draft.amount.trim(), currency);
  const rate =
    currency === ledger.accountCurrency
      ? undefined
      : draft.rate.trim() || undefined;
  if (!merchantKey(label) || label.length > 80)
    return fail("Enter a merchant name up to 80 characters.");
  if (!dateSchema.safeParse(first).success || first < today)
    return fail("Choose today or a future date through 2199.");
  if (!Number.isInteger(count) || count < 1 || count > 500)
    return fail("Enter 1 to 500 occurrences.");
  if (!amount || amount < 0n)
    return fail(
      "Enter a positive " +
        currency +
        " amount with the correct decimal places.",
    );
  if (
    currency !== ledger.accountCurrency &&
    (rate || !ledger.autoRates) &&
    !decimal(rate ?? "")?.n
  )
    return fail(
      "Enter a positive " +
        ledger.accountCurrency +
        " rate with up to 8 decimal places.",
    );

  const key = merchantKey(label);
  const existing = new Map<number, Transaction>();
  for (const row of ledger.transactions) {
    if (
      charge(row) &&
      row.currency === currency &&
      merchantKey(row.label) === key
    )
      existing.set(dayNumber(row.date), row);
  }
  for (let i = 0; i < count; i++) {
    const date = dueDate(draft, i);
    const row = {
      date,
      label,
      currency,
      amount: -amount,
      rate,
      kind,
      status: "planned" as const,
      source:
        (kind === "bill" ? billPrefix : subscriptionPrefix) +
        interval +
        " · from " +
        first,
    };
    if (!transactionSchema.safeParse({ ...row, id: "preview" }).success)
      return fail("Shorten the schedule so all dates fall within 2199.");
    const due = dayNumber(date);
    let duplicate = existing.get(due);
    for (let drift = 1; !duplicate && drift <= 3; drift++)
      duplicate = existing.get(due - drift) ?? existing.get(due + drift);
    if (duplicate) result.duplicates.push({ date, existing: duplicate });
    else result.rows.push(row);
  }
  if (!result.rows.length)
    return fail("All dates are already covered by similar charges.");
  if (result.rows.length + ledger.transactions.length > 500)
    return fail("This schedule would exceed the account’s 500-entry limit.");
  return result;
}
