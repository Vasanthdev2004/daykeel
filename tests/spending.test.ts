import { expect, test } from "vitest";
import { ratePlan } from "../src/lib/automatic-rates";
import { sample, type Ledger } from "../src/lib/ledger";
import { subscriptions } from "../src/lib/recurring";
import {
  merchantKey,
  previewBills,
  scheduledBills,
  spendingKey,
  spendingReport,
  type BillDraft,
} from "../src/lib/spending";
import { transactionsSchema, type Transaction } from "../src/lib/transactions";

const today = "2027-01-01";
const draft: BillDraft = {
  label: "  City Power ",
  first: "2027-01-31",
  kind: "bill",
  interval: "monthly",
  count: 3,
  amount: "10.03",
  currency: "USD",
  rate: "",
};
const bill = (patch: Partial<Transaction> = {}): Transaction => ({
  id: "bill",
  date: draft.first,
  label: "City Power",
  amount: -1003n,
  currency: "USD",
  kind: "bill",
  status: "settled",
  source: "Statement row 1",
  ...patch,
});
const ledger = (transactions: Transaction[] = []): Ledger => ({
  ...sample("Personal"),
  transactions,
});

test("an account rule matches normalized debits across dates and currencies without rewriting history", () => {
  const rows = [
    bill(),
    bill({
      id: "foreign",
      label: "ＣＩＴＹ   power",
      date: "2027-02-15",
      currency: "EUR",
      amount: -1200n,
      rate: "1.75",
      settlement: -1500n,
    }),
    bill({ id: "candidate", transferCandidate: true }),
    bill({ id: "transfer", transferId: "pair" }),
    bill({ id: "credit", kind: "income", amount: 4000n }),
    bill({ id: "similar", label: "City Power Company" }),
  ];
  const original = structuredClone(rows);
  const rule = { merchant: " city\tPOWER ", category: "Utilities" };
  const account = { ...ledger(rows), categoryRules: [rule] };
  const report = spendingReport(account);
  expect(report.total).toBe(3506n);
  expect(report.months.map((item) => item.delta)).toEqual([null, -506n]);
  expect(report.matches.get(merchantKey(rule.merchant))).toBe(2);
  expect(report.categories).toEqual([
    { label: "Utilities", total: 2503n },
    { label: "Uncategorized", total: 1003n },
  ]);
  expect(report.merchants[0].native).toEqual([
    { currency: "EUR", amount: 1200n, total: 1500n },
    { currency: "USD", amount: 1003n, total: 1003n },
  ]);
  expect(report.months.map((item) => [item.month, item.total])).toEqual([
    ["2027-01", 2006n],
    ["2027-02", 1500n],
  ]);
  const added = bill({ id: "new", status: "planned", date: "2027-03-29" });
  const future = spendingReport(
    { ...account, transactions: [added, ...rows] },
    { month: "2027-03" },
  );
  expect(future.categories).toEqual([{ label: "Utilities", total: 1003n }]);
  expect(future.matches.get("city power")).toBe(3);
  expect(spendingReport(ledger(rows)).categories).toEqual([
    { label: "Uncategorized", total: 3506n },
  ]);
  expect(rows).toEqual(original);
});

test("a missing rate blocks affected amounts only, including after filtering or skipping a renewal", () => {
  const month = "2027-02";
  const account = ledger([
    bill(),
    bill({
      id: "music",
      date: month + "-01",
      currency: "JPY",
      kind: "subscription",
      status: "planned",
      label: "Music",
    }),
  ]);
  const report = spendingReport(account);
  expect(report).toMatchObject({ total: null, planned: null, settled: 1003n });
  expect(report.months.map((item) => item.total)).toEqual([1003n, null]);
  expect(report.months[1].delta).toBeNull();
  expect(report.currencies[1]).toEqual({
    currency: "JPY",
    amount: 1003n,
    total: null,
  });
  expect(spendingReport(account, { skipped: ["music", "bill"] }).total).toBe(
    1003n,
  );
  expect(spendingReport(account, { kind: "subscription" }).total).toBeNull();
  expect(spendingReport(account, { status: "settled" }).total).toBe(1003n);
  expect(spendingReport(account, { month }).rows.map((row) => row.id)).toEqual([
    "music",
  ]);
});

test("pin keys ignore irrelevant rows and sort order while tracking category matches and fixed settlements", () => {
  const rows = [
    bill(),
    bill({ id: "music", currency: "KWD", settlement: -35n }),
  ];
  const key = spendingKey(rows);
  expect(spendingKey([...rows].reverse())).toEqual(key);
  expect(
    spendingKey([...rows, bill({ id: "t", transferId: "other" })]),
  ).toEqual(key);
  expect(spendingKey(rows, [{ merchant: "Unused", category: "Misc" }])).toEqual(
    key,
  );
  expect(
    spendingKey(rows, [{ merchant: "CITY POWER", category: "Utilities" }]),
  ).not.toEqual(key);
  expect(spendingKey([rows[0], { ...rows[1], settlement: -36n }])).not.toEqual(
    key,
  );
});

test("month-end anchors survive short months, leap years and year boundaries without drifting", () => {
  const dates = (patch: Partial<BillDraft>) =>
    previewBills(ledger(), { ...draft, ...patch }, today).rows.map(
      (row) => row.date,
    );
  expect(dates({})).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  expect(dates({ interval: "weekly", count: 52 })).toHaveLength(52);
  expect(dates({ first: "2028-01-30" })).toEqual([
    "2028-01-30",
    "2028-02-29",
    "2028-03-30",
  ]);
  expect(dates({ first: "2027-11-30", interval: "quarterly" })).toEqual([
    "2027-11-30",
    "2028-02-29",
    "2028-05-31",
  ]);
  expect(dates({ first: "2027-02-28", interval: "yearly" })).toEqual([
    "2027-02-28",
    "2028-02-29",
    "2029-02-28",
  ]);
  expect(dates({ first: "2027-12-25", interval: "weekly" })).toEqual([
    "2027-12-25",
    "2028-01-01",
    "2028-01-08",
  ]);
  expect(dates({ interval: "fortnightly" })).toEqual([
    "2027-01-31",
    "2027-02-14",
    "2027-02-28",
  ]);
});

test("the preview suppresses nearby settled and planned matches, rechecks at capacity and never allocates IDs", () => {
  const existing = [
    bill({ date: "2027-02-03", label: "City   POWER" }),
    bill({ id: "other", currency: "GBP", date: "2027-02-28" }),
    bill({ id: "transfer", transferCandidate: true, date: "2027-03-31" }),
  ];
  const result = previewBills(ledger(existing), draft, today);
  expect(result.duplicates).toEqual([
    { date: draft.first, existing: existing[0] },
  ]);
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0]).not.toHaveProperty("id");
  const planned = result.rows.map((row, i) => ({ ...row, id: "new" + i }));
  const rows = transactionsSchema.parse([...existing, ...planned]);
  expect(scheduledBills(rows)).toEqual(planned);
  expect(subscriptions(rows, today).planned).toEqual([]);
  const retry = previewBills(ledger(rows), draft, today);
  expect(retry.rows).toEqual([]);
  expect(retry.duplicates).toHaveLength(3);
  const nearLimit = ledger(
    Array.from({ length: 499 }, (_, i) =>
      bill({ id: String(i), label: "Other" }),
    ),
  );
  expect(previewBills(nearLimit, draft, today).error).toContain("500");
  expect(existing).toHaveLength(3);
});

test("manual rates round each charge and automatic schedules defer only missing pairs to the existing opt-in path", () => {
  const foreign: BillDraft = {
    ...draft,
    kind: "subscription",
    currency: "KWD",
    amount: "0.005",
  };
  expect(previewBills(ledger(), foreign, today).error).toContain("USD");
  const auto = { ...ledger(), autoRates: true };
  const manual = previewBills(auto, { ...foreign, rate: "1" }, today).rows.map(
    (row, i) => ({ ...row, id: String(i) }),
  );
  expect(spendingReport(ledger(manual)).total).toBe(3n);
  expect(subscriptions(manual, today).planned).toEqual(manual);
  const planned = previewBills(auto, foreign, today).rows.map((row, i) => ({
    ...row,
    id: "auto" + i,
  }));
  expect(planned).toHaveLength(3);
  expect(spendingReport(ledger(planned)).total).toBeNull();
  expect(
    ratePlan({ ...auto, transactions: [...manual, ...planned] }, today)
      .requests,
  ).toEqual([{ base: "KWD", quote: "USD", date: today }]);
  expect(ratePlan({ ...auto, transactions: manual }, today).requests).toEqual(
    [],
  );
});

test("invalid amounts, out-of-range dates and unsupported schedules are rejected in full", () => {
  for (const patch of [
    { first: "2026-12-01" },
    { first: "2027-02-29" },
    { first: "2199-12-23" },
    { count: 0 },
    { count: 501 },
    { count: 1.5 },
    { label: "   " },
    { amount: "-2" },
    { amount: "0" },
    { amount: "123.123" },
    { currency: "JPY", amount: "5.0", rate: "0.1" },
    { currency: "EUR", rate: "0" },
    { currency: "EUR", rate: "1.123456789" },
  ]) {
    const preview = previewBills(ledger(), { ...draft, ...patch }, today);
    expect(preview.error).toBeTruthy();
    expect(preview.rows).toEqual([]);
  }
});
