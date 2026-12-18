import { expect, test } from "vitest";
import {
  annualRenewalCosts,
  confirmRenewal,
  subscriptionCost,
  subscriptionKey,
  subscriptions,
} from "../src/lib/recurring";
import type { Transaction } from "../src/lib/transactions";
import { sample } from "../src/lib/ledger";
import { entries, original } from "../src/lib/scenarios";

const today = "2027-03-02";
function debit(date: string, patch: Partial<Transaction> = {}): Transaction {
  return {
    id: date,
    label: "Cloud Storage",
    date,
    amount: -1000n,
    currency: "USD",
    kind: "expense",
    status: "settled",
    source: "Statement row 2",
    ...patch,
  };
}
const jan = debit("2027-01-31");
const feb = debit("2027-02-28", { label: "CLOUD  storage", amount: -1099n });
const draft = {
  sourceId: feb.id,
  date: "2027-03-31",
  amount: -1100n,
  id: "new",
};
const march = debit("2027-03-31", { kind: "subscription", status: "planned" });

test("confirming native and foreign subscriptions uses only the selected account currency", () => {
  const local = { ...feb, kind: "subscription" as const, currency: "JPY" };
  const renewal = confirmRenewal(
    [local],
    { ...draft, rate: "0.005" },
    today,
    "JPY",
  )!;
  expect(renewal.rate).toBeUndefined();
  expect(subscriptionCost([renewal], "JPY")).toBe(1100n);
  expect(subscriptionCost([renewal], "USD")).toBeNull();
  expect(confirmRenewal([jan, feb], draft, today, "JPY")).toBeNull();
  const converted = confirmRenewal(
    [jan, feb],
    { ...draft, rate: "150.5" },
    today,
    "JPY",
  )!;
  expect(subscriptionCost([renewal, converted], "JPY")).toBe(2756n);
  expect(subscriptionKey([converted], "JPY")).not.toBe(
    subscriptionKey([converted], "USD"),
  );
  expect(subscriptionKey([], "JPY")).toBe(subscriptionKey([], "USD"));
});

test("a monthly suggestion stays out of the ledger until the user confirms one dated renewal", () => {
  const rows = [feb, jan];
  expect(subscriptions(rows, today)).toEqual({
    planned: [],
    suggestions: [{ previous: jan, last: feb, date: draft.date }],
  });
  expect(rows).toEqual([feb, jan]);
  const planned = confirmRenewal(rows, draft, today)!;
  expect(planned).toMatchObject({
    date: draft.date,
    amount: -1100n,
    currency: "USD",
    label: feb.label,
    status: "planned",
    kind: "subscription",
  });
  expect(planned.source).toContain(feb.source);
  expect(rows).toEqual([feb, jan]);
  expect(subscriptions([...rows, planned], today)).toEqual({
    planned: [planned],
    suggestions: [],
  });
  expect(
    confirmRenewal([...rows, planned], { ...draft, id: "another" }, today),
  ).toBeNull();
});

test("merchant, amount, direction, settlement, currency and monthly timing all matter", () => {
  for (const patch of [
    { label: "Cloud Office" },
    { amount: -1101n },
    { currency: "CAD" },
    { date: "2027-02-24" },
    { date: "2027-02-01" },
    { kind: "income", amount: 1000n },
    { status: "planned" },
  ] as Partial<Transaction>[]) {
    expect(
      subscriptions([jan, { ...feb, ...patch }], today).suggestions,
    ).toEqual([]);
  }
  expect(
    subscriptions([jan, { ...feb, date: "2027-02-25", amount: -1100n }], today)
      .suggestions,
  ).toHaveLength(1);
});

test("billing dates clamp to short months, restore the anchor and never propose past dates", () => {
  const renewal = (date: string) => debit(date, { kind: "subscription" });
  expect(
    subscriptions([renewal("2027-01-31")], "2027-01-31").suggestions[0].date,
  ).toBe("2027-02-28");
  expect(
    subscriptions([renewal("2028-01-31")], "2028-02-01").suggestions[0].date,
  ).toBe("2028-02-29");
  expect(
    subscriptions([renewal("2027-12-31")], "2027-12-31").suggestions[0].date,
  ).toBe("2028-01-31");
  expect(subscriptions([jan, feb], "2027-11-30").suggestions[0].date).toBe(
    "2027-12-31",
  );
  expect(subscriptions([renewal("2199-12-31")], today).suggestions).toEqual([]);
});

test("confirmation rejects stale sources, near-duplicates, unsupported dates, non-expenses and reused IDs", () => {
  const rows = [jan, feb];
  for (const patch of [
    { date: today },
    { date: "2027-04-31" },
    { sourceId: jan.id },
    { id: feb.id },
    { amount: 1n },
    { amount: 0n },
  ])
    expect(confirmRenewal(rows, { ...draft, ...patch }, today)).toBeNull();
  expect(
    confirmRenewal(
      [...rows, debit("2027-03-28", { status: "planned" })],
      draft,
      today,
    ),
  ).toBeNull();
  expect(
    confirmRenewal(
      [...rows, debit("2027-04-10", { status: "planned" })],
      { ...draft, date: "2027-04-11" },
      today,
    ),
  ).toBeNull();
});

test("an explicit subscription may be suggested from one payment, with a separate future rate", () => {
  const paid = debit(feb.date, {
    kind: "subscription",
    currency: "KWD",
    rate: "3.1",
  });
  expect(confirmRenewal([paid], draft, today)).toBeNull();
  const proposed = confirmRenewal([paid], { ...draft, rate: "3.25" }, today)!;
  expect(paid.rate).toBe("3.1");
  expect(proposed.rate).toBe("3.25");
  expect(subscriptionCost([march, proposed])).toBe(1358n);
  expect(
    subscriptionCost([march, { ...proposed, rate: undefined }]),
  ).toBeNull();
});

test("the watch key tracks discoveries and changed renewals but ignores order and unrelated imports", () => {
  const rows = [jan, feb];
  const key = subscriptionKey(rows);
  expect(subscriptionKey([jan])).not.toBe(key);
  expect(
    subscriptionKey([feb, jan, debit("2027-03-01", { label: "Coffee" })]),
  ).toBe(key);
  expect(subscriptionKey([...rows, march])).not.toBe(key);
  expect(subscriptionKey([march])).not.toBe(
    subscriptionKey([{ ...march, amount: -1001n }]),
  );
  expect(subscriptionKey([march])).not.toBe(
    subscriptionKey([{ ...march, date: "2027-03-30" }]),
  );
});

test("scenario savings can skip a planned subscription only, never the original or settled charges", () => {
  const bill = debit("2027-04-01", { kind: "bill", status: "planned" });
  const l = {
    ...sample("Personal"),
    transactions: [{ ...jan, kind: "subscription" as const }, march, bill],
  };
  const baseline = original(l);
  const scenario = {
    ...baseline,
    personal: { skipped: [jan.id, march.id, bill.id] },
  };
  expect(entries(l, scenario).map((e) => e.id)).toEqual([
    "opening",
    "tx:" + jan.id,
    "tx:" + bill.id,
  ]);
  expect(entries(l, baseline).map((e) => e.id)).toContain("tx:" + march.id);
  expect(l.transactions).toHaveLength(3);
});

test("annual estimates use the last monthly price without combining native currencies", () => {
  const yen = debit("2027-02-21", {
    currency: "JPY",
    kind: "subscription",
    amount: -450n,
  });
  const rows = [jan, feb, yen];
  const { suggestions } = subscriptions(rows, today);
  expect(annualRenewalCosts(suggestions)).toEqual([
    { currency: "JPY", amount: 5400n },
    { currency: "USD", amount: 13188n },
  ]);
  expect(rows.every((r) => r.status === "settled")).toBe(true);
});
