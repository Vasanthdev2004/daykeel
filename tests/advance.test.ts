import { expect, test } from "vitest";
import { solveAdvance } from "../src/lib/advance";
import { accountValue } from "../src/lib/currencies";
import { forecast } from "../src/lib/forecast";
import { sample, type Ledger } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import { dayNumber, type Transaction } from "../src/lib/transactions";

// Opening equals the floor. The March 1 bill consumes the deposit and leaves
// exactly the requested shortfall, in account minor units.
function book(
  gap: bigint,
  total: bigint,
  options: Partial<Transaction> = {},
  later = 0n,
  accountCurrency = "USD",
): Ledger {
  const common = {
    currency: accountCurrency,
    source: "Manual entry",
    status: "planned" as const,
  };
  const bill: Transaction = {
    ...common,
    id: "bill",
    label: "Lease",
    kind: "bill",
    amount: -(500n + gap),
    date: "2028-03-01",
  };
  const payment: Transaction = {
    ...common,
    id: "receipt",
    label: "Contract",
    kind: "invoice",
    amount: total,
    date: "2028-03-05",
    ...options,
  };
  return {
    ...sample("Personal"),
    accountCurrency,
    reserve: 100n,
    opening: 100n,
    transactions: [
      payment,
      bill,
      {
        ...common,
        id: "deposit",
        label: "Deposit",
        kind: "income",
        amount: 500n,
        status: "settled",
        date: "2028-02-26",
      },
      ...(later
        ? [{ ...bill, id: "next", date: "2028-03-08", amount: -later }]
        : []),
    ],
  };
}

test("the minimum protects every posting through the shifted date, including a same-day debit", () => {
  const ledger = book(1000n, 3000n, {}, 250n);
  const baseline = original(ledger);
  const personal = {
    payOn: "2028-03-08",
    paymentId: "receipt",
    advance: { amount: 900n, date: "2028-02-28" },
  };
  const offer = solveAdvance(ledger, { ...baseline, personal })!;
  expect(offer).toMatchObject({
    date: "2028-02-29",
    due: "2028-03-08",
    amount: 1250n,
    remainder: 1750n,
    transaction: { id: "receipt", amount: 3000n, date: "2028-03-05" },
    result: { breach: null, final: 1850n },
    less: {
      breach: { id: "tx:next", day: dayNumber("2028-03-08"), balance: 99n },
    },
  });
  expect(offer.result.series.find((row) => row.id === "advance")).toMatchObject(
    { amount: 1250n, day: dayNumber(offer.date) },
  );
  expect(
    offer.result.series.find((row) => row.id === "tx:receipt"),
  ).toMatchObject({ amount: 1750n, day: dayNumber(offer.due) });
  expect(personal.advance.amount).toBe(900n);
  expect(ledger.transactions[0].amount).toBe(3000n);
  expect(solveAdvance(ledger, baseline)?.amount).toBe(1000n);
});

test("a euro invoice keeps both native amounts and the one-cent proof", () => {
  const ledger = book(110000n, 300000n, { currency: "EUR", rate: "1.10" });
  const offer = solveAdvance(ledger, original(ledger))!;
  expect(offer).toMatchObject({
    amount: 100000n,
    remainder: 200000n,
    less: { breach: { balance: 99n } },
  });
  expect(offer.result.series.find((row) => row.id === "advance")).toMatchObject(
    { currency: "EUR", amount: 100000n, delta: 110000n },
  );
  expect(offer.amount + offer.remainder).toBe(offer.transaction.amount);
});

test("advances preserve whole yen and the receiving account's precision", () => {
  const usd = book(10001n, 40000n, { currency: "JPY", rate: "0.00666667" });
  expect(solveAdvance(usd, original(usd))).toMatchObject({
    amount: 15001n,
    remainder: 24999n,
    less: { breach: { balance: 99n } },
  });
  const kwd = book(
    6n,
    100n,
    { kind: "income", currency: "JPY", rate: "0.0025" },
    0n,
    "KWD",
  );
  expect(solveAdvance(kwd, original(kwd))).toMatchObject({
    amount: 3n,
    remainder: 97n,
    less: { breach: { balance: 99n } },
  });
});

test("a single native minor unit can move the whole payment, and zero must still breach", () => {
  const ledger = book(1n, 1n);
  const offer = solveAdvance(ledger, original(ledger))!;
  expect(offer).toMatchObject({
    amount: 1n,
    remainder: 0n,
    result: { breach: null },
    less: { breach: { id: "tx:bill" } },
  });
  expect(offer.less).toEqual(forecast(ledger, original(ledger)));
});

test("an advance is unavailable for blocked quotes, safe plans, elapsed dates or an unrepairable schedule", () => {
  const l = book(1n, 1000n);
  for (const ledger of [
    book(100n, 99n),
    book(1n, 100n, {}, 100n),
    book(1n, 100n, { currency: "EUR" }),
    book(1n, 100n, { status: "settled" }),
    book(1n, 100n, { date: "2028-02-28" }, 100n),
    { ...l, opening: 99n },
    { ...l, opening: 1000n },
    {
      ...l,
      transactions: l.transactions.filter((row) => row.id !== "deposit"),
    },
    {
      ...l,
      transactions: [
        ...l.transactions,
        {
          ...l.transactions[1],
          id: "late",
          currency: "EUR",
          date: "2028-04-05",
        },
      ],
    },
  ])
    expect(solveAdvance(ledger, original(ledger))).toBeNull();
  for (const paymentId of ["missing", "deposit", "bill"])
    expect(
      solveAdvance(l, { ...original(l), personal: { paymentId } }),
    ).toBeNull();
  const studio = sample();
  expect(solveAdvance(studio, original(studio))).toBeNull();
});

test("later charges can rule out the first pre-payment solution after settlement rounding", () => {
  const ledger = book(2n, 16n, { currency: "EUR", rate: "1.10" }, 16n);
  // 2 + 14 cents settles as 2 + 15. The first split that still yields 18
  // cents in total is 5 + 11, which settles as 6 + 12.
  expect(solveAdvance(ledger, original(ledger))).toMatchObject({
    amount: 5n,
    remainder: 11n,
    result: { breach: null, final: 100n },
    less: { breach: { id: "tx:next", balance: 99n } },
  });
});

test("large invoice search jumps over millions of unsuccessful rounded splits", () => {
  const ledger = book(
    1n,
    900000000000000000n,
    { currency: "EUR", rate: "0.00000003" },
    27000000000n,
  );
  expect(solveAdvance(ledger, original(ledger))).toMatchObject({
    amount: 50000000n,
    result: { breach: null, final: 100n },
    less: { breach: { balance: 99n } },
  });
});

test("rounded solutions agree with exhaustive native-unit search on small invoices", () => {
  for (const rate of [
    "0.13",
    "0.51",
    "0.90",
    "1.1",
    "1.56789",
    "2.25",
    "3.14",
  ]) {
    const cash = (n: bigint) => accountValue(n, "EUR", "USD", rate)!;
    for (const total of [11n, 16n, 20n, 37n, 61n]) {
      for (const gap of [1n, 2n, 5n, 11n]) {
        for (const adjustment of [-1n, 0n, 1n, 2n]) {
          const required = cash(total) + adjustment;
          if (required <= gap) continue;
          const ledger = book(
            gap,
            total,
            { currency: "EUR", rate },
            required - gap,
          );
          let expected: bigint | null = null;
          for (let n = 1n; n <= total; n++) {
            if (cash(n) >= gap && cash(n) + cash(total - n) >= required) {
              expected = n;
              break;
            }
          }
          const actual = solveAdvance(ledger, original(ledger));
          expect(
            actual?.amount ?? null,
            `rate=${rate} total=${total} gap=${gap} required=${required}`,
          ).toBe(expected);
        }
      }
    }
  }
});
