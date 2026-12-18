import { expect, test } from "vitest";
import { ratePlan, staleRate } from "../src/lib/automatic-rates";
import { sample } from "../src/lib/ledger";
import {
  rateKey,
  type RateQuote,
  type RateRequest,
} from "../src/lib/rates-client";
import {
  settledValue,
  transactionSchema,
  type Transaction,
} from "../src/lib/transactions";

const today = "2026-04-10";
const yesterday = "2026-04-09";
const pending: Transaction = {
  id: "a",
  kind: "expense",
  amount: -101n,
  label: "Private purchase",
  date: "2026-05-01",
  currency: "EUR",
  status: "planned",
  source: "Manual entry",
};
const quote = {
  source: "Frankfurter",
  fetched: yesterday,
  observed: yesterday,
} as const;
const ledger = (...transactions: Transaction[]) => ({
  ...sample("Personal"),
  autoRates: true,
  transactions,
});
const response = (
  request: RateRequest,
  observed = request.date,
): RateQuote => ({
  ...request,
  source: "Frankfurter",
  observed,
  rate: "1.12500000",
});

test("a one-time lookup works without opting in and never reads a sample workspace", () => {
  const off = { ...sample("Personal"), transactions: [pending] };
  expect(ratePlan(off, today).requests).toEqual([]);
  expect(ratePlan(off, today, "refresh").requests).toEqual([
    { base: "EUR", quote: "USD", date: today },
  ]);
  expect(
    ratePlan({ ...off, space: "Studio" }, today, "refresh").requests,
  ).toEqual([]);
  expect(ratePlan(ledger(), today).requests).toEqual([]);
});

test("only distinct native-to-account pairs and applicable dates are sent", () => {
  const l = ledger(
    pending,
    { ...pending, id: "b", date: "2026-06-01" },
    { ...pending, id: "c", date: yesterday, status: "settled" },
    { ...pending, id: "d", currency: "KWD" },
  );
  l.accountCurrency = "KWD";
  const plan = ratePlan(l, today);
  expect(plan.requests).toEqual([
    { base: "EUR", quote: "KWD", date: today },
    { base: "EUR", quote: "KWD", date: yesterday },
  ]);
  const { rows, missing } = plan.merge([
    response(plan.requests[1], "2026-04-08"),
    response(plan.requests[0]),
  ]);
  expect(missing.size).toBe(0);
  expect(rows[0]).toMatchObject({
    ...pending,
    quote: { source: "Frankfurter", observed: today, fetched: today },
    rate: "1.12500000",
  });
  expect(settledValue(rows[0], "KWD")).toBe(-1136n);
  expect(rows[1].quote).toEqual(rows[0].quote);
  expect(rows[2].quote?.observed).toBe("2026-04-08");
  expect(rows[3]).toBe(l.transactions[3]);
  expect(pending.rate).toBeUndefined();
  for (const row of rows)
    expect(transactionSchema.safeParse(row).success).toBe(true);
});

test("manual rates, fixed settlements including zero, and quoted settlements stay fixed even on explicit refresh", () => {
  const settled = { ...pending, status: "settled", date: today } as const;
  const l = ledger(
    { ...pending, rate: "1.01" },
    { ...settled, id: "b", rate: "1.02", quote },
    { ...settled, id: "c", settlement: 0n },
    { ...settled, id: "d", settlement: -123n },
    { ...settled, id: "e", rate: "1.03" },
  );
  expect(ratePlan(l, today, "refresh").requests).toEqual([]);
  l.transactions.push({ ...settled, id: "f" });
  const plan = ratePlan(l, today, "refresh");
  const { rows } = plan.merge([response(plan.requests[0])]);
  for (let i = 0; i < 5; i++) expect(rows[i]).toBe(l.transactions[i]);
  expect(rows[5].rate).toBe("1.12500000");
  expect(ratePlan(ledger(...rows), today, "refresh").requests).toEqual([]);
});

test("planned rates refresh daily until their payment date, preserving unchanged rows", () => {
  const planned = { ...pending, rate: "1.12500000", quote };
  const historical = { ...planned, id: "b", date: yesterday };
  expect(staleRate(planned, today)).toBe(true);
  expect(staleRate(historical, today)).toBe(false);
  const plan = ratePlan(ledger(planned, historical), today);
  expect(plan.requests).toHaveLength(1);
  // A weekend lookup can return the same observation with a new fetch date.
  const same = response(plan.requests[0], yesterday);
  const { rows } = plan.merge([same]);
  expect(staleRate(rows[0], today)).toBe(false);
  expect(rows[1]).toBe(historical);
  const updated = ledger(...rows);
  expect(ratePlan(updated, today).requests).toEqual([]);
  expect(ratePlan(updated, today, "refresh").merge([same]).rows).toBe(
    updated.transactions,
  );
  expect(ratePlan(updated, "2026-04-11").requests).toHaveLength(1);
});

test("unavailable or older quotes leave existing values intact and only failed pairs retry", () => {
  const l = ledger(
    pending,
    { ...pending, id: "b", currency: "GBP", quote, rate: "1.45" },
    { ...pending, id: "c", currency: "JPY" },
  );
  const plan = ratePlan(l, today);
  expect(plan.merge([]).rows).toBe(l.transactions);
  const [ok, older, unavailable] = plan.requests;
  const { rows, missing } = plan.merge([
    response(ok),
    response(older, "2026-04-08"),
  ]);
  expect(rows[1]).toBe(l.transactions[1]);
  expect(settledValue(rows[2])).toBeNull();
  expect(missing).toEqual(new Set([rateKey(older), rateKey(unavailable)]));
  const retry = ratePlan(ledger(...rows), today, missing);
  expect(retry.requests).toEqual([older, unavailable]);
  const retried = retry.merge([response(older), response(unavailable)]);
  expect(retried.missing.size).toBe(0);
  expect(retried.rows[0]).toBe(rows[0]);
});
