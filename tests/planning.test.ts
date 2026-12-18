import { expect, test } from "vitest";
import { solveAdvance } from "../src/lib/advance";
import { settledValue, type Transaction } from "../src/lib/transactions";
import {
  applyPlanning,
  debtSchedule,
  defaultPlanningDates,
  planningSchema,
  schedule,
} from "../src/lib/planning";
import { forecast } from "../src/lib/forecast";
import { original } from "../src/lib/scenarios";
import { sample } from "../src/lib/ledger";

const dates = { start: "2028-01-31", end: "2028-03-31" };
const income: Transaction = {
  id: "pay",
  label: "Salary",
  amount: 200000n,
  currency: "EUR",
  rate: "1.1",
  date: dates.start,
  kind: "income",
  status: "planned",
  source: "Manual",
};
const bill: Transaction = {
  ...income,
  id: "bill",
  label: "Lease",
  amount: -100000n,
  date: dates.end,
  kind: "bill",
};
const fx = { ...dates, currency: "EUR", bps: -1000 };

test("FX adjusts only dated foreign estimates and preserves each original rate and source", () => {
  const unchanged: Transaction[] = [
    { ...income, id: "past", status: "settled" },
    { ...bill, id: "fixed", status: "settled", settlement: -99899n },
    { ...bill, id: "outside", date: "2028-04-01" },
    { ...bill, id: "local", currency: "USD" },
    { ...bill, id: "other", currency: "JPY" },
    { ...income, id: "missing", rate: undefined },
    { ...income, id: "transfer", transferId: "internal" },
    { ...income, id: "pending", transferCandidate: true },
  ];
  const rows: Transaction[] = [
    income,
    {
      ...bill,
      rate: "1.2",
      quote: {
        source: "Frankfurter",
        fetched: dates.start,
        observed: dates.start,
      },
    },
    ...unchanged,
  ];
  const before = structuredClone(rows);
  const stressed = applyPlanning(rows, "USD", { fx });
  expect(stressed[0]).toMatchObject({ rate: "0.99", amount: income.amount });
  expect(stressed[1]).toMatchObject({ rate: "1.08", quote: undefined });
  expect(stressed.slice(2)).toEqual(unchanged);
  expect(settledValue(stressed[3])).toBe(-99899n);
  expect(settledValue(stressed[7])).toBeNull();
  expect(rows).toEqual(before);
  expect(applyPlanning(rows, "USD")).toEqual(before);
  expect(defaultPlanningDates(rows)).toEqual({
    start: "2028-01-31",
    end: "2028-02-28",
  });
});

test("FX keeps all twelve decimals until settlement, even at the limits", () => {
  const [tiny, large] = applyPlanning(
    [
      { ...income, rate: "0.00000001", amount: 500000000000n },
      { ...bill, rate: "999999999.99999999" },
    ],
    "USD",
    { fx: { ...fx, bps: -9999 } },
  );
  expect(tiny.rate).toBe("0.000000000001");
  expect(settledValue(tiny)).toBe(1n);
  expect(settledValue(large)).toBe(-10000000000n);
  const [doubled] = applyPlanning(
    [{ ...bill, rate: "999999999.99999999" }],
    "USD",
    { fx: { ...fx, bps: 10000 } },
  );
  expect(doubled.rate).toBe("1999999999.99999998");
  expect(settledValue(doubled)).toBe(-200000000000000n);
});

test("leave pauses eligible income and invoices inclusively, retaining bills, actuals and transfers", () => {
  const kept: Transaction[] = [
    bill,
    { ...income, id: "opening", status: "settled" },
    { ...income, id: "transfer", transferId: "internal" },
    { ...income, id: "candidate", transferCandidate: true },
    { ...income, id: "back", date: "2028-04-01" },
  ];
  const rows: Transaction[] = [
    income,
    { ...income, id: "invoice", kind: "invoice", date: dates.end },
    ...kept,
  ];
  expect(applyPlanning(rows, "USD", { leave: dates })).toEqual(kept);
});

test("payroll follows the first payday's anchor through leap February, without phantom dates", () => {
  const hiring = { ...dates, amount: 300n, frequency: "monthly" as const };
  expect(schedule({ hiring }, "hiring").map((r) => r.date)).toEqual([
    "2028-01-31",
    "2028-02-29",
    "2028-03-31",
  ]);
  expect(
    schedule(
      { hiring: { ...hiring, firstPay: "2028-03-01", frequency: "biweekly" } },
      "hiring",
    ).map((r) => r.date),
  ).toEqual(["2028-03-01", "2028-03-15", "2028-03-29"]);
  expect(
    schedule(
      { hiring: { ...hiring, firstPay: "2028-03-24", frequency: "weekly" } },
      "hiring",
    ),
  ).toEqual([
    { date: "2028-03-24", payment: 300n },
    { date: "2028-03-31", payment: 300n },
  ]);
});

test("savings deposits add to the exact target, including sub-period remainders", () => {
  const savings = { ...dates, amount: 100n };
  const deposits = schedule({ savings }, "savings");
  expect(deposits.map((d) => d.payment)).toEqual([34n, 33n, 33n]);
  expect(deposits.at(-1)?.remaining).toBe(0n);
  const row = { ...bill, id: "scenario:savings:2028-01-31" };
  const result = applyPlanning([row], "JPY", {
    savings: { ...savings, amount: 1n },
  });
  expect(result).toHaveLength(2);
  expect(result[1]).toMatchObject({ amount: -1n, currency: "JPY" });
  expect(result[1].id).not.toBe(row.id);
});

test("monthly loan payments include rounded interest and reconcile the last payment", () => {
  const debt = { start: dates.start, amount: 100000n, months: 12, bps: 1200 };
  const payments = debtSchedule(debt);
  expect(payments).toHaveLength(12);
  expect(payments[0]).toEqual({
    date: dates.start,
    payment: 8885n,
    interest: 1000n,
    remaining: 92115n,
  });
  expect(payments[1]).toMatchObject({ date: "2028-02-29", interest: 921n });
  expect(payments.at(-1)).toMatchObject({ date: "2028-12-31", remaining: 0n });
  for (const amount of [1n, 999n, 7800000n, 8700000000000013n]) {
    for (const bps of [0, 1, 749, 10000]) {
      const schedule = debtSchedule({ ...debt, amount, bps });
      expect(
        schedule.every(
          (p) =>
            p.payment > 0n && p.remaining! >= 0n && p.payment >= p.interest!,
        ),
      ).toBe(true);
      expect(schedule.at(-1)?.remaining).toBe(0n);
      expect(
        schedule.reduce((sum, p) => sum + p.payment - p.interest!, 0n),
      ).toBe(amount);
    }
  }
  expect(
    debtSchedule({ ...debt, amount: 100n, months: 3, bps: 0 }).map(
      (p) => p.payment,
    ),
  ).toEqual([33n, 33n, 34n]);
});

test("invalid dates, rates, amounts and overlong schedules cannot enter saved scenarios", () => {
  const debt = { start: dates.start, months: 12, bps: 0, amount: 1n };
  const hiring = { ...dates, frequency: "weekly", amount: 1n };
  expect(
    planningSchema.safeParse({ focus: "debt", fx, debt, hiring, leave: dates })
      .success,
  ).toBe(true);
  for (const invalid of [
    { fx: { ...fx, bps: -10000 } },
    { fx: { ...fx, currency: "XXX" } },
    { leave: { ...dates, start: "2028-04-01" } },
    { leave: { ...dates, end: "2028-02-30" } },
    { debt: { ...debt, months: 601 } },
    { debt: { ...debt, start: "2199-11-30" } },
    { debt: { ...debt, amount: 0n } },
    { debt: { ...debt, bps: 1.2 } },
    { debt: { ...debt, start: "" } },
    { hiring: { ...hiring, firstPay: "2028-01-29" } },
    { hiring: { ...hiring, end: "2050-01-01" } },
    { savings: { ...dates, amount: 10n ** 18n } },
    { savings: { ...dates, end: "2100-01-01", amount: 1n } },
  ])
    expect(planningSchema.safeParse(invalid).success).toBe(false);
});

test("combined future plans expose the largest reserve gap without rewriting any transaction", () => {
  const ledger = {
    ...sample("Personal"),
    transactions: [income, bill],
    opening: 50000n,
    reserve: 10000n,
  };
  const plan = original(ledger);
  const planning = {
    leave: dates,
    fx,
    savings: { ...dates, amount: 3000n },
    hiring: { ...dates, amount: 2000n, frequency: "monthly" as const },
    debt: { start: dates.start, amount: 1000n, months: 2, bps: 0 },
  };
  const base = forecast(ledger, plan);
  expect(base).toMatchObject({ final: 160000n, gap: 0n });
  expect(forecast(ledger, { ...plan, personal: { planning } })).toMatchObject({
    final: -59000n,
    gap: 69000n,
    breach: { id: "tx:bill" },
  });
  expect(forecast(ledger, plan)).toEqual(base);
});

test("a moved split invoice keeps its original rate window and pauses both legs during leave", () => {
  const receipt = { ...income, date: "2028-03-30", rate: "1.00000001" };
  const ledger = {
    ...sample("Personal"),
    transactions: [
      {
        ...income,
        id: "deposit",
        date: "2028-03-01",
        currency: "USD",
        status: "settled" as const,
        amount: 10000n,
      },
      { ...bill, date: "2028-03-12", currency: "USD", amount: -20000n },
      receipt,
    ],
  };
  const planning = { fx: { ...fx, bps: -1001 } };
  const personal = { paymentId: receipt.id, payOn: "2028-04-20", planning };
  const plan = { ...original(ledger), personal };
  const offer = solveAdvance(ledger, plan)!;
  expect(offer).toMatchObject({
    transaction: { rate: "0.899900008999" },
    due: "2028-04-20",
    date: "2028-03-11",
    result: { breach: null },
    less: { gap: 1n },
  });
  expect(offer.amount + offer.remainder).toBe(receipt.amount);
  const split = {
    ...personal,
    advance: { amount: offer.amount, date: offer.date },
  };
  expect(forecast(ledger, { ...plan, personal: split })).toEqual(offer.result);
  const paused = {
    ...plan,
    personal: {
      ...split,
      planning: {
        ...planning,
        leave: { start: receipt.date, end: receipt.date },
      },
    },
  };
  expect(forecast(ledger, paused)).toMatchObject({
    final: -10000n,
    gap: 10000n,
  });
  expect(solveAdvance(ledger, paused)).toBeNull();
  expect(receipt.rate).toBe("1.00000001");
});
