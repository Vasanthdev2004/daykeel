import {
  dayNumber,
  settledValue,
  transactionSchema,
  type Transaction,
} from "./transactions";

export type Suggestion = {
  last: Transaction;
  previous?: Transaction;
  date: string;
};

function merchant(row: Transaction) {
  return (
    row.currency +
    ":" +
    row.label.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase()
  );
}

// Never let Date overflow from a short month into the following month.
function billingDate(month: string, offset: number, anchor: number) {
  const [year, number] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, number + offset, 0));
  end.setUTCDate(Math.min(anchor, end.getUTCDate()));
  return end.toISOString().slice(0, 10);
}

function day(date: string) {
  return Number(date.slice(-2));
}

function closeDate(a: string, b: string) {
  return Math.abs(dayNumber(a) - dayNumber(b)) <= 3;
}

// Two settled debits with at most a 10% price change and three days of
// settlement drift are evidence for a suggestion, never a ledger mutation.
function repeats(previous: Transaction, last: Transaction) {
  const change = last.amount - previous.amount;
  return (
    (change < 0n ? -change : change) * 10n <= -previous.amount &&
    closeDate(billingDate(previous.date, 1, day(previous.date)), last.date)
  );
}

function nextDate(
  last: Transaction,
  previous: Transaction | undefined,
  today: string,
) {
  // Recover a Jan 31 anchor after a Feb 28 (or 29) settlement.
  let anchor = day(last.date);
  if (previous && billingDate(last.date, 0, 31) === last.date)
    anchor = Math.max(anchor, day(previous.date));
  const next = billingDate(last.date, 1, anchor);
  if (next > today) return next;
  const current = billingDate(today, 0, anchor);
  return current > today ? current : billingDate(today, 1, anchor);
}

function byDate(a: Transaction, b: Transaction) {
  return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
}

export function subscriptions(
  rows: Transaction[],
  today = new Date().toISOString().slice(0, 10),
) {
  const groups = new Map<string, Transaction[]>();
  const planned: Transaction[] = [];
  const suggestions: Suggestion[] = [];
  for (const row of rows) {
    if (row.amount >= 0n || row.transferId || row.transferCandidate) continue;
    const key = merchant(row);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
    if (row.status === "planned" && row.kind === "subscription")
      planned.push(row);
  }
  for (const group of groups.values()) {
    const paid = group.filter((row) => row.status === "settled").sort(byDate);
    const last = paid.at(-1);
    if (!last) continue;
    const prior = paid.at(-2);
    const previous = prior && repeats(prior, last) ? prior : undefined;
    if (!previous && last.kind !== "subscription") continue;
    const date = nextDate(last, previous, today);
    // A scheduled renewal or an expense already listed near its due date
    // covers this merchant. No second charge should be offered.
    if (
      date > "2199-12-31" ||
      group.some(
        (row) =>
          row.status === "planned" &&
          (row.kind === "subscription" || closeDate(row.date, date)),
      )
    )
      continue;
    suggestions.push({ last, previous, date });
  }
  suggestions.sort(
    (a, b) => a.date.localeCompare(b.date) || byDate(a.last, b.last),
  );
  return { planned: planned.sort(byDate), suggestions };
}

// A run-rate for the suggested monthly charges, grouped in native units.
// No extra payments are inserted into the forecast.
export function annualRenewalCosts(suggestions: Suggestion[]) {
  const totals = new Map<string, bigint>();
  for (const { last } of suggestions)
    totals.set(
      last.currency,
      (totals.get(last.currency) ?? 0n) - 12n * last.amount,
    );
  return Array.from(totals, ([currency, amount]) => ({ currency, amount }));
}

export function confirmRenewal(
  rows: Transaction[],
  draft: {
    sourceId: string;
    date: string;
    amount: bigint;
    rate?: string;
    id: string;
  },
  today = new Date().toISOString().slice(0, 10),
  accountCurrency = "USD",
): Transaction | null {
  // Re-check live rows, since the proposed entry may have been imported
  // or its source edited while a suggestion was on screen.
  const source = subscriptions(rows, today).suggestions.find(
    (s) => s.last.id === draft.sourceId,
  )?.last;
  if (
    !source ||
    rows.length >= 500 ||
    draft.date <= today ||
    draft.date <= source.date ||
    rows.some(
      (row) =>
        row.id === draft.id ||
        (!row.transferId &&
          !row.transferCandidate &&
          row.amount < 0n &&
          merchant(row) === merchant(source) &&
          closeDate(row.date, draft.date)),
    )
  )
    return null;
  const result = transactionSchema.safeParse({
    id: draft.id,
    date: draft.date,
    label: source.label,
    amount: draft.amount,
    currency: source.currency,
    kind: "subscription",
    status: "planned",
    rate: source.currency === accountCurrency ? undefined : draft.rate,
    source: "Renewal from " + source.date + " · " + source.source.slice(0, 90),
  });
  return result.success && settledValue(result.data, accountCurrency) !== null
    ? result.data
    : null;
}

// Sorting by date and ID keeps an unrelated import or CSV reordering quiet.
export function subscriptionKey(
  rows: Transaction[],
  accountCurrency = "USD",
): string {
  const { planned, suggestions } = subscriptions(rows);
  const key = (row: Transaction) => [
    row.id,
    row.label,
    row.currency,
    row.amount.toString(),
    row.date,
    row.rate,
  ];
  return JSON.stringify([
    planned.length || suggestions.length ? accountCurrency : null,
    planned.map(key),
    suggestions.map(({ last, previous, date }) => [
      date,
      key(last),
      previous && key(previous),
    ]),
  ]);
}

export function subscriptionCost(
  rows: Transaction[],
  accountCurrency = "USD",
): bigint | null {
  let total = 0n;
  for (const row of rows) {
    const amount = settledValue(row, accountCurrency);
    if (amount === null) return null;
    total -= amount;
  }
  return total;
}
