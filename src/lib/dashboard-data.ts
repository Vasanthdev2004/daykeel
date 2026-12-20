import { accountId, accountName, accounts } from "./accounts";
import { metricLabels } from "./dashboard-catalog";
import { forecast, type Forecast, type Posting } from "./forecast";
import type { Ledger } from "./ledger";
import { original, type Scenario } from "./scenarios";
import { merchantKey } from "./spending";
import type { Store } from "./tools";
import { dateLabel, dayNumber, isoDay } from "./transactions";

export type Dataset =
  | "balances"
  | "cashflow"
  | "categories"
  | "merchants"
  | "accounts"
  | "renewals"
  | "bridge"
  | "coverage"
  | "activity"
  | "transactions";
export type Metric =
  | "closing"
  | "opening"
  | "lowest"
  | "reserve"
  | "income"
  | "expenses"
  | "net"
  | "gap"
  | "savings";
export type DashboardFilter = {
  period: "all" | "first" | "last";
  status: "all" | "planned" | "settled";
};
export type Datum = {
  id: string;
  label: string;
  value: bigint;
  previous?: bigint;
  currency: string;
  day?: number;
  date?: string;
  detail?: string;
  kind?: "total" | "delta";
};
export type DataResult = { rows: Datum[]; blocked?: string; note?: string };
export type DashboardContext = {
  book: Store;
  l: Ledger;
  p: Scenario;
  f: Forecast;
  baseline: Forecast;
};

const sampleStart = dayNumber("2027-03-01");
const calendarDay = (ledger: Ledger, day: number) =>
  ledger.space === "Personal" ? day : sampleStart + day - 1;
const transfer = (row: Posting) =>
  row.transaction?.transferId || row.transaction?.transferCandidate;
const expense = (row: Posting) => row.delta < 0n && !transfer(row);

// Imported labels are text only. Don't let control characters change the
// reading order of an adjacent amount or status.
function text(label: string) {
  return (
    label
      .replace(/[\u202a-\u202e\u2066-\u2069]/gu, "")
      .replace(/\s+/gu, " ")
      .trim() || "Unnamed"
  );
}

type Period = { start: number; end: number; status: DashboardFilter["status"] };

// Use posted deltas, never reapply a rate or round a group of payments.
// Carry matching earlier entries into opening before measuring the new low.
function summarize(series: Posting[], period: Period, reserve: bigint) {
  let opening = series[0].balance;
  const rows: Posting[] = [];
  for (const row of series) {
    if (row.day > period.end) break;
    if (row.id === "opening") continue;
    const status = row.status === "settled" ? "settled" : "planned";
    if (period.status !== "all" && status !== period.status) continue;
    if (row.day < period.start) opening += row.delta;
    else rows.push(row);
  }
  let closing = opening,
    lowest = opening,
    income = 0n,
    expenses = 0n,
    transfers = 0n;
  for (const row of rows) {
    closing += row.delta;
    if (closing < lowest) lowest = closing;
    if (transfer(row)) transfers += row.delta;
    else if (row.delta < 0n) expenses -= row.delta;
    else income += row.delta;
  }
  return {
    rows,
    opening,
    closing,
    lowest,
    income,
    expenses,
    transfers,
    net: closing - opening,
    gap: reserve > lowest ? reserve - lowest : 0n,
  };
}

function projection(
  ledger: Ledger,
  f: Forecast,
  baseline: Forecast,
  filter: DashboardFilter,
) {
  if (f.blocked) return { blocked: "Rate needed for " + text(f.blocked.label) };
  if (baseline.blocked)
    return {
      blocked: "Original plan needs a rate for " + text(baseline.blocked.label),
    };
  // Both plans use identical boundaries, even if a payment moved out of range.
  const start = Math.min(f.series[0].day, baseline.series[0].day);
  const end =
    ledger.space === "Personal"
      ? Math.max(f.series.at(-1)!.day, baseline.series.at(-1)!.day)
      : 31;
  const midpoint = Math.floor((start + end) / 2);
  const period = {
    start: filter.period === "last" ? midpoint + 1 : start,
    end: filter.period === "first" ? midpoint : end,
    status: filter.status,
  };
  const current = summarize(f.series, period, ledger.reserve);
  const previous = summarize(baseline.series, period, ledger.reserve);
  const note: string[] = [];
  if (period.start > period.end) {
    note.push("Only one day on file. The second half has no further entries.");
  } else if (filter.period !== "all") {
    const date = (day: number) => dateLabel(calendarDay(ledger, day), true);
    note.push(date(period.start) + " – " + date(period.end) + ".");
    if (period.start > start)
      note.push("Opening includes earlier matching entries.");
  }
  if (filter.status !== "all")
    note.push(
      filter.status === "settled"
        ? "Opening plus settled entries only."
        : "Opening plus planned and conditional entries only.",
    );
  return { current, previous, period, note: note.join(" ") || undefined };
}
type Projection = Extract<ReturnType<typeof projection>, { period: Period }>;

export function dashboardMetric(
  { l, f, baseline }: DashboardContext,
  metric: Metric,
  filter: DashboardFilter,
): DataResult {
  const cell = {
    id: metric,
    label: metricLabels[metric],
    currency: l.accountCurrency,
  };
  if (metric === "reserve") return { rows: [{ ...cell, value: l.reserve }] };
  const data = projection(l, f, baseline, filter);
  if (!data.current) return { rows: [], blocked: data.blocked };
  const { current, previous, note } = data;
  if (metric === "savings")
    return {
      rows: [
        {
          ...cell,
          value: previous.expenses - current.expenses,
          detail: "Compared with original expenses",
        },
      ],
      note,
    };
  return {
    rows: [{ ...cell, value: current[metric], previous: previous[metric] }],
    note,
  };
}

function accountRows(
  { book, l, f, baseline }: DashboardContext,
  filter: DashboardFilter,
): DataResult {
  const rows: Datum[] = [];
  const list =
    l.space === "Personal"
      ? accounts(book).map((w) => ({
          id: accountId(w),
          label: accountName(w),
          ledger: w.ledger,
        }))
      : [{ id: l.space, label: l.space, ledger: l }];
  for (const { id, label, ledger } of list) {
    const focused =
      id === (l.space === "Personal" ? (l.accountId ?? "primary") : l.space);
    const base = focused ? baseline : forecast(ledger, original(ledger));
    const data = projection(
      focused ? l : ledger,
      focused ? f : base,
      base,
      filter,
    );
    if (!data.current)
      return { rows: [], blocked: text(label) + " · " + data.blocked };
    rows.push({
      id,
      label: text(label),
      currency: ledger.accountCurrency,
      value: data.current.closing,
      previous: data.previous.closing,
      detail: focused ? "Current scenario" : "Original plan",
    });
  }
  const notes = [];
  if (filter.period !== "all")
    notes.push("Each account uses its own date range.");
  if (filter.status !== "all")
    notes.push("Opening plus matching entries only.");
  if (new Set(rows.map((row) => row.currency)).size > 1)
    notes.push("Each balance is in its account currency.");
  return { rows, note: notes.join(" ") || undefined };
}

// Preserve every changed day, including the original date of a moved payment.
function datedRows(
  l: Ledger,
  { current, previous, period }: Projection,
  dataset: "balances" | "cashflow" | "activity",
) {
  const balances = dataset === "balances";
  const days = new Set<number>(
    balances ? [Math.min(period.start, period.end), period.end] : [],
  );
  const aggregate = (rows: Posting[]) => {
    const totals = new Map<number, bigint>();
    for (const row of rows) {
      if (dataset === "activity" && !expense(row)) continue;
      days.add(row.day);
      const amount = dataset === "activity" ? -row.delta : row.delta;
      totals.set(row.day, (totals.get(row.day) ?? 0n) + amount);
    }
    return totals;
  };
  const after = aggregate(current.rows),
    before = aggregate(previous.rows);
  const year = (day: number) => isoDay(calendarDay(l, day)).slice(0, 4);
  const long = year(period.start) !== year(period.end);
  let a = current.opening,
    b = previous.opening;
  return [...days]
    .sort((x, y) => x - y)
    .map((day) => {
      const absolute = calendarDay(l, day);
      const date = isoDay(absolute);
      a = (balances ? a : 0n) + (after.get(day) ?? 0n);
      b = (balances ? b : 0n) + (before.get(day) ?? 0n);
      return {
        id: date,
        day,
        date,
        label: dateLabel(absolute, long),
        currency: l.accountCurrency,
        value: a,
        previous: b,
      };
    });
}

function spendingRows(
  l: Ledger,
  { current, previous }: Projection,
  dataset: "categories" | "merchants" | "renewals",
) {
  const rules = new Map(
    l.categoryRules?.map((r) => [merchantKey(r.merchant), r.category]),
  );
  const groups = new Map<string, Datum>();
  for (const [rows, field] of [
    [current.rows, "value"],
    [previous.rows, "previous"],
  ] as const) {
    for (const row of rows) {
      if (!expense(row)) continue;
      if (
        dataset === "renewals" &&
        row.id !== "renewal" &&
        row.transaction?.kind !== "subscription"
      )
        continue;
      const label =
        dataset !== "categories"
          ? row.label
          : row.id === "purchase" || row.id.startsWith("basket:")
            ? "Purchases"
            : row.id === "rent"
              ? "Rent"
              : row.id === "renewal"
                ? "Subscriptions"
                : (rules.get(merchantKey(row.label)) ?? "Uncategorized");
      const id = merchantKey(label);
      const group = groups.get(id) ?? {
        id,
        label: text(label),
        value: 0n,
        previous: 0n,
        currency: l.accountCurrency,
      };
      group[field] = (group[field] ?? 0n) - row.delta;
      groups.set(id, group);
    }
  }
  return [...groups.values()]
    .filter((group) => group.value > 0n)
    .sort((a, b) =>
      a.value > b.value
        ? -1
        : a.value < b.value
          ? 1
          : a.label.localeCompare(b.label),
    );
}

function bridgeRows(l: Ledger, { current, previous }: Projection): Datum[] {
  const steps: Datum[] = [];
  for (const id of [
    "opening",
    "income",
    "expenses",
    "transfers",
    "closing",
  ] as const) {
    if (id === "transfers" && !current.transfers && !previous.transfers)
      continue;
    const sign = id === "expenses" ? -1n : 1n;
    steps.push({
      id,
      currency: l.accountCurrency,
      label: id === "transfers" ? "Net transfers" : metricLabels[id],
      value: current[id] * sign,
      previous: previous[id] * sign,
      kind: id === "opening" || id === "closing" ? "total" : "delta",
    });
  }
  return steps;
}

function coverage(
  l: Ledger,
  { current, previous, note }: Projection,
): DataResult {
  // A transfer receipt contributes to cash even when a different outgoing
  // transfer offsets it. Net transfers alone cannot recover that first stage.
  const available = (plan: Projection["current"]) =>
    plan.rows.reduce(
      (sum, row) => (row.delta > 0n ? sum + row.delta : sum),
      plan.opening,
    );
  const currency = l.accountCurrency;
  const rows = [
    {
      id: "available",
      label: "Opening + inflows",
      currency,
      value: available(current),
      previous: available(previous),
    },
    {
      id: "closing",
      label: "After outflows",
      currency,
      value: current.closing,
      previous: previous.closing,
    },
    {
      id: "margin",
      label: "After reserve",
      currency,
      value: current.closing - l.reserve,
      previous: previous.closing - l.reserve,
    },
  ];
  const timing =
    current.gap > 0n
      ? "The balance dips below reserve during this period."
      : "These totals combine the whole period. Check daily balances for payment timing.";
  const table =
    rows[0].value <= 0n ||
    rows.some(
      (row, i) => row.value < 0n || (i > 0 && row.value > rows[i - 1].value),
    );
  return {
    rows,
    note: [
      note,
      timing,
      table &&
        "A funnel must start above zero, stay at or above zero and never increase.",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export function dashboardData(
  ctx: DashboardContext,
  dataset: Dataset,
  filter: DashboardFilter,
): DataResult {
  if (dataset === "accounts") return accountRows(ctx, filter);
  const { l, f, baseline } = ctx;
  const data = projection(l, f, baseline, filter);
  if (!data.current) return { rows: [], blocked: data.blocked };
  const { note } = data;
  switch (dataset) {
    case "balances":
    case "cashflow":
    case "activity":
      return { rows: datedRows(l, data, dataset), note };
    case "categories":
    case "merchants":
    case "renewals":
      return { rows: spendingRows(l, data, dataset), note };
    case "bridge":
      return { rows: bridgeRows(l, data), note };
    case "coverage":
      return coverage(l, data);
    case "transactions": {
      const before = new Map(
        data.previous.rows.map((row) => [row.id, row.delta]),
      );
      return {
        rows: data.current.rows.map((row) => ({
          id: row.id,
          label: text(row.label),
          currency: l.accountCurrency,
          day: row.day,
          date: isoDay(calendarDay(l, row.day)),
          value: row.delta,
          previous: before.get(row.id),
          detail: (transfer(row) ? "Transfer · " : "") + row.status,
        })),
        note,
      };
    }
  }
}
