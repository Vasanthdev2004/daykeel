import { expect, test } from "vitest";
import { convert, money, settle } from "../src/lib/money";
import { sample, type Ledger } from "../src/lib/ledger";
import { original, tryDate, type Scenario } from "../src/lib/scenarios";
import { forecast, balanceOn } from "../src/lib/forecast";
import { solve, maximumPrice } from "../src/lib/solver";

const ledger = sample();
const start = original(ledger);
const late = tryDate(start, "invoice", 19);
const split = { ...late, early: 100000n };
function run(p: Scenario, l: Ledger = ledger) {
  const result = forecast(l, p);
  if (result.blocked) throw Error(result.blocked.id);
  return { ...result, rentDay: balanceOn(result.series, 12) };
}
test("both close at $3000, only one misses rent", () => {
  expect(run(start)).toMatchObject({
    final: 300000n,
    rentDay: 300000n,
    breach: null,
  });
  expect(run(late)).toMatchObject({
    final: 300000n,
    rentDay: -30000n,
    gap: 110000n,
    breach: { day: 12, id: "rent" },
  });
  expect(start.invoice).toBe(5);
});
test("purchase deferral respects lock and same-day debit priority", () => {
  expect(run(tryDate(late, "purchase", 22))).toMatchObject({
    rentDay: 90000n,
    breach: null,
    final: 300000n,
  });
  expect(tryDate({ ...late, locked: true }, "purchase", 22).purchase).toBe(8);
  expect(run(tryDate(start, "invoice", 12)).breach?.balance).toBe(-30000n);
});
test("minimum conditional split, one cent proof and cap", () => {
  expect(solve(ledger, late)).toMatchObject({
    reason: "split",
    early: 100000n,
    remainder: 200000n,
    proof: { balance: 79999n },
  });
  expect(run(split)).toMatchObject({
    rentDay: 80000n,
    final: 300000n,
    breach: null,
  });
  expect(solve(ledger, { ...late, cap: 90000n }).reason).toBe("cap");
  expect(run({ ...late, early: 90000n })).toMatchObject({
    rentDay: 69000n,
    gap: 11000n,
  });
});
test("new bill changes the saved proposal", () => {
  const l = { ...ledger, renewal: true };
  expect(run(split, l)).toMatchObject({ rentDay: 58000n, gap: 22000n });
  expect(solve(l, split)).toMatchObject({
    early: 120000n,
    remainder: 180000n,
    result: { final: 278000n, lowest: { balance: 80000n } },
  });
});
test("weaker EUR and missing quotes", () => {
  const l = { ...ledger, rates: { ...ledger.rates, eur: "1.00" } };
  expect(solve(l, late)).toMatchObject({
    early: 110000n,
    result: { final: 270000n },
  });
  expect(
    forecast({ ...ledger, rates: { ...ledger.rates, eur: "" } }, start).blocked
      ?.id,
  ).toBe("invoice");
});
test("opening breach cannot be fixed later", () => {
  const l = { ...ledger, reserve: 350000n };
  expect(run(late, l).breach?.day).toBe(1);
  expect(solve(l, late).reason).toBe("timing");
});
test("last affordable yen before payday", () => {
  expect(maximumPrice(ledger, late)).toBe(15000n);
  expect(settle(15001n, "JPY", ledger.rates)).toBe(10001n);
  expect(run({ ...late, price: 15001n }).gap).toBe(1n);
});
test("decimal rates, half up for negative and positive, three decimal KWD", () => {
  expect(convert(100n, "USD", "KWD", "0.3065")).toBe(307n);
  expect(convert(-100n, "USD", "KWD", "0.3065")).toBe(-307n);
  expect(money(307n, "KWD")).toBe("KWD 0.307");
  expect(money(-79999n)).toBe("−$799.99");
});
test("reporting preferences do not affect settlement", () => {
  const l = { ...ledger, reporting: "JPY" };
  expect(run(late, l)).toEqual(run(late));
});
test("a missing JPY quote or impossible reserve blocks a price", () => {
  expect(
    maximumPrice({ ...ledger, rates: { ...ledger.rates, jpy: "" } }, late),
  ).toBeNull();
  expect(maximumPrice({ ...ledger, reserve: 350000n }, late)).toBeNull();
});
