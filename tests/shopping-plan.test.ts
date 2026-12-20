import { expect, test } from "vitest";
import { forecast } from "../src/lib/forecast";
import { sample } from "../src/lib/ledger";
import { backupText, readBackup } from "../src/lib/library";
import { original, type BasketItem } from "../src/lib/scenarios";
import { scheduleBasket } from "../src/lib/shopping-plan";
import { initial, updateLedger } from "../src/lib/tools";
import { dayNumber, isoDay, type Transaction } from "../src/lib/transactions";

const kit = [
  { name: "Portrait lens", date: "2027-03-02", amount: 120000n },
  { name: "Tripod", date: "2027-03-02", amount: 55000n },
];

test("either item fits, both together break the reserve, and the suggested schedule is verified", () => {
  const l = sample(),
    p = original(l);
  for (const item of kit)
    expect(forecast(l, { ...p, basket: [item] })).toMatchObject({
      breach: null,
    });
  expect(forecast(l, { ...p, basket: kit })).toMatchObject({
    gap: 5000n,
    lowest: { balance: 75000n, day: 2 },
  });
  const next = scheduleBasket(l, p, kit)!;
  expect(next.schedule.map((item) => item.date)).toEqual([
    "2027-03-02",
    "2027-03-06",
  ]);
  expect(next.result).toMatchObject({
    breach: null,
    final: 125000n,
    lowest: { balance: 125000n },
  });
  expect(kit[1].date).toBe("2027-03-02");
  expect(p.basket).toBeUndefined();
});

test("fixed purchases can change the choice or rule out a move entirely", () => {
  const l = sample(),
    p = original(l);
  expect(
    scheduleBasket(l, p, [kit[0], { ...kit[1], fixed: true }])?.schedule[0]
      .date,
  ).toBe("2027-03-06");
  expect(
    scheduleBasket(
      l,
      p,
      kit.map((item) => ({ ...item, fixed: true })),
    ),
  ).toBeNull();
  expect(scheduleBasket(l, p, [{ ...kit[0], amount: 220001n }])).toBeNull();
  expect(scheduleBasket(l, { ...p, invoice: 19 }, kit)).toBeNull();
  expect(
    scheduleBasket({ ...l, rates: { ...l.rates, jpy: "" } }, p, kit),
  ).toBeNull();
});

function payment(status: Transaction["status"]): Transaction {
  return {
    id: "pay",
    date: "2027-04-01",
    kind: "income",
    status,
    amount: 250000n,
    currency: "INR",
    label: "Pay",
    source: "manual",
  };
}
test("Personal uses account minor units, pending credits last and settled credits first", () => {
  const l = {
    ...sample("Personal"),
    accountCurrency: "INR",
    transactions: [payment("planned")],
  };
  const p = original(l);
  expect(scheduleBasket(l, p, kit)?.schedule.map((i) => i.date)).toEqual([
    "2027-04-02",
    "2027-04-02",
  ]);
  const paid = scheduleBasket(
    { ...l, transactions: [payment("settled")] },
    p,
    kit,
  )!;
  expect(paid.schedule.map((i) => i.date)).toEqual([
    "2027-04-01",
    "2027-04-01",
  ]);
  expect(paid.result.final).toBe(75000n);
  expect(paid.result.series.map((row) => row.id)).toEqual([
    "opening",
    "tx:pay",
    "basket:0",
    "basket:1",
  ]);
});

test("the chosen dates minimize the number of moves, then total days, across different posting orders", () => {
  const l = {
    ...sample("Personal"),
    accountCurrency: "INR",
    opening: 110n,
    transactions: [
      { ...payment("planned"), date: "2027-03-02", amount: 70n },
      { ...payment("planned"), id: "later", date: "2027-03-04", amount: 110n },
    ],
  };
  const p = original(l);
  const start = dayNumber("2027-03-01");
  for (const amounts of [
    [60n, 100n, 80n],
    [120n, 10n, 100n],
    [100n, 80n, 120n],
    [70n, 80n, 140n],
  ]) {
    const items: BasketItem[] = amounts.map((amount, i) => ({
      amount,
      name: "Order " + i,
      date: isoDay(start + i),
    }));
    const rank = (basket: BasketItem[]) =>
      basket.reduce(
        (sum, item, i) =>
          sum +
          (item.date === items[i].date
            ? 0
            : 100 + dayNumber(item.date) - start - i),
        0,
      );
    let best = Infinity;
    for (let a = 0; a <= 4; a++)
      for (let b = 1; b <= 4; b++)
        for (let c = 2; c <= 4; c++) {
          const basket = items.map((item, i) => ({
            ...item,
            date: isoDay(start + [a, b, c][i]),
          }));
          const trial = forecast(l, { ...p, basket });
          if (!trial.blocked && !trial.breach)
            best = Math.min(best, rank(basket));
        }
    const next = scheduleBasket(l, p, items);
    expect(next ? rank(next.schedule) : Infinity).toBe(best);
  }
});

test("baskets round trip, restrict account currency changes and reject malformed backups", () => {
  const store = initial();
  store.Personal.tools[0].plan.basket = kit;
  store.Studio.tools[0].plan.basket = kit;
  expect(readBackup(backupText(store))?.Studio.tools[0].plan.basket).toEqual(
    kit,
  );
  expect(updateLedger(store.Personal, { accountCurrency: "EUR" })).toBe(
    store.Personal,
  );
  for (const invalid of [
    [{ ...kit[0], amount: 0n }],
    [{ ...kit[0], date: "2027-04-01" }],
    Array(7).fill(kit[0]),
  ]) {
    store.Studio.tools[0].plan.basket = invalid;
    expect(readBackup(backupText(store))).toBeNull();
  }
});
