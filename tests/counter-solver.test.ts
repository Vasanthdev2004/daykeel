import { expect, test } from "vitest";
import { solveAdvance } from "../src/lib/advance";
import { forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { original, type Scenario } from "../src/lib/scenarios";
import { maximumPrice, offerLimit } from "../src/lib/solver";
import { dayNumber, type Transaction } from "../src/lib/transactions";

const studio = sample();
const offer = {
  ...original(studio),
  invoice: 19,
  locked: true,
  early: 90000n,
  cap: 90000n,
};

function boundary(ledger: Ledger, plan: Scenario, price: bigint) {
  const limit = offerLimit(ledger, plan);
  if (limit.kind !== "limit") throw Error(limit.kind);
  expect(limit.price).toBe(price);
  expect(limit.result).toEqual(forecast(ledger, { ...plan, price }));
  expect(limit.result.breach).toBeNull();
  expect(limit.more).toEqual(forecast(ledger, { ...plan, price: price + 1n }));
  expect(limit.more.breach.balance).toBeLessThan(ledger.reserve);
  return limit;
}

test("the proposed advance survives the price solve and the invoice stays whole", () => {
  const before = structuredClone({ studio, offer });
  expect(maximumPrice(studio, offer)).toBe(15000n);
  const { result, more } = boundary(studio, offer, 163500n);
  expect(result.series.map((p) => [p.day, p.amount, p.balance])).toEqual([
    [1, 250000n, 250000n],
    [8, -163500n, 141000n],
    [11, 90000n, 240000n],
    [12, -160000n, 80000n],
    [19, 210000n, 311000n],
  ]);
  expect(more.breach).toMatchObject({ id: "rent", day: 12, balance: 79999n });
  expect({ studio, offer }).toEqual(before);
  // The cap gives permission to ask up to this amount. Only the selected
  // advance may be counted.
  boundary(studio, { ...offer, early: 87300n }, 159045n);
  boundary(studio, { ...offer, early: 0n }, 15000n);
});

test("a renewal changes the ceiling without changing the previous price", () => {
  expect(offerLimit(studio, { ...offer, invoice: 11 })).toEqual({
    kind: "invalid",
  });
  const book = { ...studio, renewal: true };
  const plan = { ...offer, price: 163500n };
  expect(forecast(book, plan)).toMatchObject({
    lowest: { balance: 58000n },
    gap: 22000n,
  });
  const { result } = boundary(book, plan, 130500n);
  expect(result.lowest.balance).toBe(80000n);
  expect(result.final).toBe(311000n);
  expect(plan.price).toBe(163500n);
  expect(offerLimit(book, { ...offer, early: 0n })).toMatchObject({
    kind: "impossible",
    result: { breach: { id: "rent", balance: 68000n } },
  });
});

test("the offer cannot fund a purchase before it arrives or repair a prior breach", () => {
  const large = { ...offer, early: 200000n, cap: null };
  const { more } = boundary(studio, large, 255000n);
  expect(more.breach).toMatchObject({ id: "purchase", day: 8 });
  expect(offerLimit({ ...studio, reserve: 350000n }, large)).toMatchObject({
    kind: "impossible",
    result: { breach: { id: "opening", day: 1 } },
  });
});

test("a zero limit differs from an impossible purchase, including sub-cent rounding", () => {
  const ledger = { ...studio, reserve: 189000n };
  boundary(ledger, offer, 0n);
  // At 200 yen per dollar the first yen costs exactly half a cent.
  boundary({ ...ledger, rates: { ...ledger.rates, jpy: "200" } }, offer, 0n);
  boundary({ ...ledger, rates: { ...ledger.rates, jpy: "300" } }, offer, 1n);
  expect(offerLimit({ ...ledger, reserve: 189001n }, offer).kind).toBe(
    "impossible",
  );
});

test("missing rates identify the affected posting even when testing a zero price", () => {
  for (const [rate, id] of [
    ["eur", "advance"],
    ["jpy", "purchase"],
  ]) {
    const ledger = { ...studio, rates: { ...studio.rates, [rate]: "" } };
    expect(offerLimit(ledger, offer)).toMatchObject({
      kind: "blocked",
      blocked: { id },
    });
  }
});

const invoice: Transaction = {
  id: "editing",
  date: "2027-05-18",
  amount: 6000000n,
  currency: "INR",
  label: "Editing fee",
  status: "planned",
  kind: "invoice",
  source: "Manual",
};
const rent: Transaction = {
  ...invoice,
  id: "rent",
  label: "Rent",
  kind: "bill",
  date: "2027-05-10",
  amount: -2500000n,
};
const personal = {
  ...sample("Personal"),
  opening: 5000000n,
  reserve: 1500000n,
  accountCurrency: "INR",
  transactions: [invoice, rent],
};
const equipment = {
  ...original(personal),
  price: 3000000n,
  personal: {
    spendOn: "2027-05-07",
    paymentId: invoice.id,
    advance: { date: "2027-05-09", amount: 1200000n },
  },
};

test("a ₹12,000 proposal on the editor's fee supports ₹22,000 for equipment", () => {
  expect(solveAdvance(personal, equipment)).toMatchObject({
    amount: 2000000n,
    date: "2027-05-09",
  });
  const { result, more } = boundary(personal, equipment, 2200000n);
  expect(result.lowest).toMatchObject({
    day: dayNumber(rent.date),
    balance: 1500000n,
  });
  expect(result.final).toBe(6300000n);
  expect(more.breach.balance).toBe(1499999n);
});

test("Personal debits precede same-day advances and later commitments still count", () => {
  const delayed = {
    ...equipment,
    personal: {
      ...equipment.personal,
      advance: { amount: 1200000n, date: rent.date },
    },
  };
  boundary(personal, delayed, 1000000n);
  const later = { ...rent, id: "tax", date: "2027-05-20", amount: -5000000n };
  const book = { ...personal, transactions: [...personal.transactions, later] };
  const { more } = boundary(book, equipment, 2000000n);
  expect(more.breach.id).toBe("tx:tax");
});
