import { expect, test } from "vitest";
import {
  dashboardData,
  dashboardMetric,
  type DashboardContext,
  type DashboardFilter,
  type Dataset,
  type Metric,
} from "../src/lib/dashboard-data";
import { forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import { initial, workspace } from "../src/lib/tools";
import { dayNumber, type Transaction } from "../src/lib/transactions";

const all: DashboardFilter = { period: "all", status: "all" };
const first: DashboardFilter = { ...all, period: "first" };
const last: DashboardFilter = { ...all, period: "last" };
const planned: DashboardFilter = { ...all, status: "planned" };
const settled: DashboardFilter = { ...all, status: "settled" };

function context(l: Ledger, p = original(l)): DashboardContext {
  const book = initial();
  book.current = l.space;
  book[l.space].ledger = l;
  return { book, l, p, f: forecast(l, p), baseline: forecast(l, original(l)) };
}

function metric(ctx: DashboardContext, key: Metric, filter = all) {
  return dashboardMetric(ctx, key, filter).rows[0].value;
}
function rows(ctx: DashboardContext, key: Dataset, filter = all) {
  return dashboardData(ctx, key, filter).rows;
}
function entry(
  id: string,
  date: string,
  amount: bigint,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    label: id,
    date,
    amount,
    kind: amount > 0n ? "income" : "expense",
    currency: "USD",
    status: "planned",
    source: "Test",
    ...extra,
  };
}

test("Studio levels and daily changes use the same calendar when an invoice moves", () => {
  const l = sample();
  const ctx = context(l, { ...original(l), invoice: 19 });
  expect(metric(ctx, "closing")).toBe(300000n);
  expect(metric(ctx, "lowest")).toBe(-30000n);
  expect(metric(ctx, "gap")).toBe(110000n);
  expect(
    rows(ctx, "balances").map(({ date, value, previous }) => [
      date,
      value,
      previous,
    ]),
  ).toEqual([
    ["2027-03-01", 250000n, 250000n],
    ["2027-03-05", 250000n, 580000n],
    ["2027-03-08", 130000n, 460000n],
    ["2027-03-12", -30000n, 300000n],
    ["2027-03-19", 300000n, 300000n],
    ["2027-03-31", 300000n, 300000n],
  ]);
  expect(
    rows(ctx, "cashflow").map((r) => [r.day, r.value, r.previous]),
  ).toEqual([
    [5, 0n, 330000n],
    [8, -120000n, -120000n],
    [12, -160000n, -160000n],
    [19, 330000n, 0n],
  ]);
  expect(rows(ctx, "accounts")).toMatchObject([
    { label: "Studio", value: 300000n, currency: "USD" },
  ]);
  expect(rows(ctx, "transactions").map((r) => r.id)).toEqual([
    "purchase",
    "rent",
    "invoice",
  ]);
  expect(metric(ctx, "closing", first)).toBe(-30000n);
  expect(metric(ctx, "opening", last)).toBe(-30000n);
  expect(metric(ctx, "net", last)).toBe(330000n);
  expect(metric(ctx, "closing", settled)).toBe(250000n);
  expect(rows(ctx, "transactions", settled)).toEqual([]);
});

test("lowest balance includes an intraday dip even if the day closes above reserve", () => {
  const l = sample();
  const ctx = context(l, { ...original(l), invoice: 12 });
  expect(rows(ctx, "balances").find((r) => r.day === 12)?.value).toBe(300000n);
  expect(metric(ctx, "lowest")).toBe(-30000n);
  expect(metric(ctx, "gap")).toBe(110000n);
});

test("a planned filter includes conditional receipts and both halves conserve the split", () => {
  const l = { ...sample(), renewal: true };
  const ctx = context(l, { ...original(l), invoice: 19, early: 120000n });
  expect(metric(ctx, "income", planned)).toBe(330000n);
  expect(metric(ctx, "income", first)).toBe(132000n);
  expect(metric(ctx, "income", last)).toBe(198000n);
  expect(metric(ctx, "lowest", planned)).toBe(80000n);
  expect(metric(ctx, "closing", planned)).toBe(278000n);
  expect(rows(ctx, "renewals")).toMatchObject([
    { label: "Software renewal", value: 22000n },
  ]);
  expect(rows(ctx, "categories").map((r) => [r.label, r.value])).toEqual([
    ["Rent", 160000n],
    ["Purchases", 120000n],
    ["Subscriptions", 22000n],
  ]);
});

test("Household binds only its own transaction labels, reserve and balances", () => {
  const l = sample("Household");
  const ctx = context(l);
  expect(rows(ctx, "accounts").map((r) => r.label)).toEqual(["Household"]);
  expect(rows(ctx, "transactions").map((r) => r.label)).toEqual([
    "Freelance pay",
    "Laptop purchase",
    "Rent",
  ]);
  expect(metric(ctx, "opening")).toBe(210000n);
  expect(metric(ctx, "expenses")).toBe(180000n);
  expect(metric(ctx, "closing")).toBe(228000n);
  expect(metric(ctx, "reserve", last)).toBe(80000n);
});

test("fixed settlements, native precision, skipped renewals and category rules feed the same spending figures", () => {
  const l: Ledger = {
    ...sample("Personal"),
    opening: 60000n,
    categoryRules: [{ merchant: "Film club", category: "Leisure" }],
    transactions: [
      entry("a", "2026-12-28", -1001n, {
        label: "Film club",
        currency: "KWD",
        rate: "3.25",
        kind: "subscription",
      }),
      entry("b", "2026-12-29", -1001n, {
        label: " FILM   Club ",
        currency: "JPY",
        status: "settled",
        settlement: -11n,
        rate: "0.02",
        kind: "subscription",
      }),
      entry("c", "2027-01-03", -880n, {
        label: "film club",
        kind: "subscription",
      }),
      entry("d", "2027-01-05", -1200n, {
        label: "Park\u202e\nfees",
        kind: "bill",
      }),
    ],
  };
  const ctx = context(l, { ...original(l), personal: { skipped: ["c"] } });
  expect(metric(ctx, "savings")).toBe(880n);
  expect(metric(ctx, "expenses")).toBe(1536n);
  expect(metric(ctx, "expenses", settled)).toBe(11n);
  expect(metric(ctx, "opening", last)).toBe(59664n);
  expect(metric(ctx, "opening", { ...last, status: "settled" })).toBe(59989n);
  expect(rows(ctx, "renewals")).toMatchObject([
    { label: "Film club", value: 336n, previous: 1216n },
  ]);
  expect(rows(ctx, "categories").map((r) => [r.label, r.value])).toEqual([
    ["Uncategorized", 1200n],
    ["Leisure", 336n],
  ]);
  expect(rows(ctx, "merchants").map((r) => [r.label, r.value])).toEqual([
    ["Park fees", 1200n],
    ["Film club", 336n],
  ]);
  expect(
    rows(ctx, "activity")
      .filter((r) => r.value > 0n)
      .map((r) => [r.date, r.value]),
  ).toEqual([
    ["2026-12-28", 325n],
    ["2026-12-29", 11n],
    ["2027-01-05", 1200n],
  ]);
  expect(rows(ctx, "transactions")[0]).toMatchObject({
    day: dayNumber("2026-12-28"),
    date: "2026-12-28",
    value: -325n,
    currency: "USD",
  });
});

test("multicurrency balances stay separate and transfers change cash but never income or spending", () => {
  const l: Ledger = {
    ...sample("Personal"),
    opening: 100000n,
    transactions: [
      entry("out", "2027-03-01", -50000n, { transferId: "pair" }),
      entry("uncertain", "2027-03-02", 10000n, { transferCandidate: true }),
      entry("fee", "2027-03-03", -1100n),
    ],
  };
  const ctx = context(l, {
    ...original(l),
    price: 50n,
    personal: { spendOn: "2027-03-01" },
  });
  const second = workspace("Personal");
  second.ledger = {
    ...second.ledger,
    accountId: "tokyo",
    accountName: "Travel",
    accountCurrency: "JPY",
    transactions: [
      entry("in", "2027-03-01", 75000n, {
        transferId: "pair",
        currency: "JPY",
      }),
    ],
  };
  ctx.book.otherAccounts = [second];
  const copy = structuredClone(ctx.book);
  expect(
    rows(ctx, "accounts").map((r) => [
      r.label,
      r.value,
      r.currency,
      r.previous,
    ]),
  ).toEqual([
    ["Main account", 58850n, "USD", 58900n],
    ["Travel", 75000n, "JPY", 75000n],
  ]);
  expect(metric(ctx, "income")).toBe(0n);
  expect(metric(ctx, "expenses")).toBe(1150n);
  expect(metric(ctx, "net")).toBe(-41150n);
  expect(metric(ctx, "savings")).toBe(-50n);
  expect(rows(ctx, "merchants").map((r) => r.value)).toEqual([1100n, 50n]);
  expect(rows(ctx, "bridge").map((r) => [r.kind, r.value])).toEqual([
    ["total", 100000n],
    ["delta", 0n],
    ["delta", -1150n],
    ["delta", -40000n],
    ["total", 58850n],
  ]);
  expect(rows(ctx, "coverage").map((r) => [r.value, r.previous])).toEqual([
    [110000n, 110000n],
    [58850n, 58900n],
    [58850n, 58900n],
  ]);
  expect(ctx.book).toEqual(copy);
});

test("coverage uses period totals without implying that a late receipt protects rent", () => {
  const l = sample();
  const ctx = context(l, { ...original(l), invoice: 19 });
  const combined = dashboardData(ctx, "coverage", all);
  expect(combined.rows.map((r) => r.value)).toEqual([
    580000n,
    300000n,
    220000n,
  ]);
  expect(combined.note).toContain("below reserve");
  const early = dashboardData(ctx, "coverage", first);
  expect(early.rows.map((r) => [r.value, r.previous])).toEqual([
    [250000n, 580000n],
    [-30000n, 300000n],
    [-110000n, 220000n],
  ]);
  expect(early.note).toContain("funnel");
  expect(rows(ctx, "coverage", last).map((r) => r.value)).toEqual([
    300000n,
    300000n,
    220000n,
  ]);
  expect(rows(ctx, "coverage", settled).map((r) => r.value)).toEqual([
    250000n,
    250000n,
    170000n,
  ]);
});

test("coverage keeps signed KWD minor units when a large balance falls one unit short", () => {
  const opening = 987654321012345678n;
  const l = {
    ...sample("Personal"),
    opening,
    accountCurrency: "KWD",
    reserve: opening,
    transactions: [entry("fee", "2027-02-01", -1n, { currency: "KWD" })],
  };
  const data = dashboardData(context(l), "coverage", all);
  expect(data.rows.map((r) => [r.currency, r.value])).toEqual([
    ["KWD", opening],
    ["KWD", opening - 1n],
    ["KWD", -1n],
  ]);
  expect(data.note).toContain("funnel");
});

test("missing rates never appear as zero and a blocked peer cannot poison another account", () => {
  const l = {
    ...sample("Personal"),
    opening: 123n,
    transactions: [
      entry("Foreign fee", "2027-02-01", -100n, { currency: "KWD" }),
    ],
  };
  const ctx = context(l);
  for (const key of [
    "cashflow",
    "balances",
    "bridge",
    "coverage",
    "activity",
    "transactions",
    "accounts",
    "merchants",
    "renewals",
    "categories",
  ] as const) {
    const data = dashboardData(ctx, key, all);
    expect(data.blocked).toContain("Foreign fee");
    expect(data.rows).toEqual([]);
  }
  expect(dashboardMetric(ctx, "expenses", all).blocked).toContain(
    "Foreign fee",
  );
  const other = context({ ...sample("Personal"), opening: 500n });
  other.book.otherAccounts = [
    {
      ...workspace("Personal"),
      ledger: { ...l, accountId: "b", accountName: "Travel" },
    },
  ];
  expect(dashboardData(other, "accounts", all).blocked).toContain("Travel");
  expect(metric(other, "closing")).toBe(500n);
  const missingSample = context({
    ...sample(),
    rates: { eur: "", jpy: "150" },
  });
  expect(dashboardMetric(missingSample, "income", all).blocked).toContain(
    "Client invoice",
  );
});

test("empty accounts and single-day ledgers retain exact bigint balances", () => {
  const l = { ...sample("Personal"), opening: 987654321012345678n };
  for (const filter of [all, first, last]) {
    const ctx = context(l);
    expect(rows(ctx, "balances", filter)).toMatchObject([{ value: l.opening }]);
    expect(rows(ctx, "merchants", filter)).toEqual([]);
    expect(metric(ctx, "closing", filter)).toBe(l.opening);
  }
  const ctx = context({
    ...l,
    transactions: [entry("annual fee", "2027-03-14", -1n)],
  });
  expect(rows(ctx, "balances")[0].value).toBe(l.opening - 1n);
  expect(rows(ctx, "cashflow")).toMatchObject([{ value: -1n }]);
  expect(rows(ctx, "transactions", first)).toHaveLength(1);
  expect(rows(ctx, "transactions", last)).toEqual([]);
  expect(metric(ctx, "opening", last)).toBe(l.opening - 1n);
  expect(metric(ctx, "net", last)).toBe(0n);
});

test("moving a Personal payment uses the proposed dates and conserves both halves of the ledger", () => {
  const l: Ledger = {
    ...sample("Personal"),
    opening: 50000n,
    reserve: 20000n,
    transactions: [
      entry("utility", "2026-12-30", -8000n, {
        status: "settled",
        kind: "bill",
      }),
      entry("client", "2027-01-08", 50000n, {
        kind: "invoice",
        currency: "EUR",
        rate: "1.10",
      }),
      entry("rent", "2027-01-10", -40000n, { kind: "bill" }),
    ],
  };
  const ctx = context(l, {
    ...original(l),
    personal: {
      paymentId: "client",
      payOn: "2027-01-25",
      advance: { date: "2027-01-07", amount: 15000n },
    },
  });
  expect(rows(ctx, "transactions").map((r) => [r.id, r.date, r.value])).toEqual(
    [
      ["tx:utility", "2026-12-30", -8000n],
      ["advance", "2027-01-07", 16500n],
      ["tx:rent", "2027-01-10", -40000n],
      ["tx:client", "2027-01-25", 38500n],
    ],
  );
  for (const status of ["all", "planned", "settled"] as const) {
    const full = { ...all, status },
      early = { ...first, status },
      late = { ...last, status };
    expect(metric(ctx, "opening", late)).toBe(metric(ctx, "closing", early));
    expect(metric(ctx, "closing", late)).toBe(metric(ctx, "closing", full));
    for (const key of ["income", "expenses", "net", "savings"] as const) {
      expect(metric(ctx, key, early) + metric(ctx, key, late)).toBe(
        metric(ctx, key, full),
      );
    }
    for (const filter of [full, early, late]) {
      const net = metric(ctx, "net", filter);
      expect(
        rows(ctx, "cashflow", filter).reduce(
          (total, row) => total + row.value,
          0n,
        ),
      ).toBe(net);
      expect(
        rows(ctx, "bridge", filter)
          .filter((row) => row.kind === "delta")
          .reduce((total, row) => total + row.value, 0n),
      ).toBe(net);
      expect(rows(ctx, "balances", filter).at(-1)?.value).toBe(
        metric(ctx, "closing", filter),
      );
    }
  }
  expect(metric(ctx, "gap")).toBe(1500n);
});
