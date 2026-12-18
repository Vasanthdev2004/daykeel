import { expect, test } from "vitest";
import { personalFields, sampleFields } from "../src/lib/dashboard-catalog";
import { formPreview, isFormField } from "../src/lib/dashboard-form";
import { sample } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import type { Transaction } from "../src/lib/transactions";

const client: Transaction = {
  id: "invoice",
  label: "Design fee",
  kind: "invoice",
  amount: 300000n,
  status: "planned",
  date: "2027-03-05",
  currency: "EUR",
  rate: "1.10",
  source: "Manual",
};
const personal = {
  ...sample("Personal"),
  opening: 250000n,
  reserve: 80000n,
  transactions: [
    client,
    {
      ...client,
      id: "rent",
      kind: "bill",
      amount: -160000n,
      date: "2027-03-12",
      currency: "USD",
      label: "Rent",
    },
    {
      ...client,
      id: "renewal",
      kind: "subscription",
      amount: -20000n,
      date: "2027-03-09",
      label: "Software",
    },
  ] as Transaction[],
};

test("the field catalog is restricted by workspace", () => {
  expect(isFormField("price", false)).toBe(true);
  expect(isFormField("invoiceDate", true)).toBe(false);
  expect(isFormField("payment", false)).toBe(false);
  expect(isFormField("skipRenewals", true)).toBe(true);
  expect(isFormField("reserve", true)).toBe(false);
  expect(isFormField("constructor", true)).toBe(false);
});

test("opening or resetting any supported field combination leaves its plan intact", () => {
  for (const ledger of [sample(), sample("Household"), personal]) {
    const keys = ledger.space === "Personal" ? personalFields : sampleFields;
    const plan = original(ledger);
    for (let mask = 1; mask < 2 ** keys.length; mask++) {
      const fields = keys.filter((_, i) => mask & (1 << i));
      const view = formPreview(ledger, plan, fields, {});
      expect(view.errors).toEqual({});
      expect(view.patch).toEqual({});
      expect(view.changed).toBe(false);
      expect(view.result?.blocked).toBeNull();
    }
  }
});

test("drafts only preview explicitly listed inputs, in any order, using the same exact reserve boundary", () => {
  const l = sample();
  const p = original(l);
  const draft = {
    price: "163500",
    invoiceDate: "2027-03-19",
    advance: "900",
    purchaseDate: "2027-03-20",
  };
  const a = formPreview(l, p, ["advance", "price", "invoiceDate"], draft);
  expect(a.result).toMatchObject({
    gap: 0n,
    lowest: { day: 12, balance: 80000n },
  });
  expect(a.patch).toEqual({ early: 90000n, price: 163500n, invoice: 19 });
  expect(
    formPreview(l, p, ["price", "invoiceDate", "advance"], {
      ...draft,
      price: "163501",
    }).result,
  ).toMatchObject({ gap: 1n });
  expect(p).toEqual(original(l));
  expect(l).toEqual(sample());
});

test("invalid dates, locked purchases, caps and split constraints block a preview", () => {
  const l = sample("Household");
  const p = {
    ...original(l),
    locked: true,
    invoice: 19,
    cap: 80000n,
    early: 70000n,
  };
  for (const draft of [
    { purchaseDate: "2027-03-22" },
    { invoiceDate: "2027-02-29" },
    { invoiceDate: "2027-04-10" },
    { invoiceDate: "2027-03-11" },
    { advance: "800.01" },
    { advance: "-1" },
    { price: "299.99" },
  ]) {
    const view = formPreview(
      l,
      p,
      ["price", "purchaseDate", "advance", "invoiceDate"],
      draft,
    );
    expect(view.result).toBeNull();
    expect(view.errors).not.toEqual({});
  }
  expect(
    formPreview(l, p, ["invoiceDate"], { invoiceDate: "2027-03-10" }).result,
  ).toBeNull();
  expect(
    formPreview(l, p, ["invoiceDate", "advance"], {
      invoiceDate: "2027-03-10",
      advance: "0",
    }).errors,
  ).toEqual({});
});

test("Personal drafts combine selected payments, a split, proposed purchases and subscription skips without writing the ledger", () => {
  const prior = structuredClone(personal);
  const plan = original(personal);
  const view = formPreview(
    personal,
    plan,
    ["skipRenewals", "payment", "payDate", "advance", "price", "purchaseDate"],
    {
      payment: "invoice",
      payDate: "2027-03-19",
      advanceDate: "2027-03-11",
      advance: "1000",
      skipRenewals: ["renewal"],
      price: "1200",
      purchaseDate: "2027-03-08",
    },
  );
  expect(view.result).toMatchObject({
    gap: 0n,
    lowest: { balance: 80000n },
    final: 300000n,
  });
  expect(view.patch.personal).toEqual({
    paymentId: client.id,
    spendOn: "2027-03-08",
    payOn: "2027-03-19",
    advance: { date: "2027-03-11", amount: 100000n },
    skipped: ["renewal"],
  });
  const applied = { ...plan, ...view.patch };
  expect(
    formPreview(personal, applied, ["advance", "payDate", "skipRenewals"], {})
      .changed,
  ).toBe(false);
  expect(
    formPreview(personal, applied, ["payDate"], { payDate: "2027-03-11" })
      .result,
  ).toBeNull();
  expect(
    formPreview(personal, applied, ["advance"], { advance: "0" }).patch.personal
      ?.advance,
  ).toBeUndefined();
  expect(personal).toEqual(prior);
});

test("Personal contributions cannot be taken from settled payments, transfers or time off", () => {
  const l = {
    ...personal,
    transactions: [
      ...personal.transactions,
      { ...client, id: "settled", status: "settled" as const },
      { ...client, id: "transfer", transferCandidate: true },
      {
        ...client,
        id: "settledSubscription",
        kind: "subscription" as const,
        amount: -123n,
        status: "settled" as const,
      },
    ],
  };
  const plan = original(l);
  for (const id of [
    "settled",
    "transfer",
    "settledSubscription",
    "rent",
    "invented",
  ]) {
    expect(
      formPreview(l, plan, ["payment"], { payment: id }).result,
    ).toBeNull();
    expect(
      formPreview(l, plan, ["skipRenewals"], { skipRenewals: [id] }).result,
    ).toBeNull();
  }
  const paused = formPreview(
    l,
    {
      ...plan,
      personal: {
        planning: { leave: { start: "2027-03-01", end: "2027-03-31" } },
      },
    },
    ["payDate", "advance"],
    { payDate: "2027-03-19", advance: "80" },
  );
  expect(paused.paused).toBe(true);
  expect(paused.changed).toBe(false);
  expect(
    formPreview(sample("Personal"), plan, ["payment", "advance", "payDate"], {
      advance: "800",
    }).changed,
  ).toBe(false);
});

test("selecting a different payment cannot transfer the previous advance or its date, and missing FX stays blocked", () => {
  const l = {
    ...personal,
    transactions: [
      ...personal.transactions,
      { ...client, id: "second", currency: "KWD", amount: 5625n, rate: "3.25" },
    ],
  };
  const plan = {
    ...original(l),
    personal: {
      paymentId: "invoice",
      payOn: "2027-03-19",
      advance: { date: "2027-03-11", amount: 100000n },
    },
  };
  const preview = (advance: string) =>
    formPreview(l, plan, ["advance", "payment", "payDate"], {
      payment: "second",
      advance,
    });
  const next = preview("0");
  expect(next.patch.personal).toEqual({
    paymentId: "second",
    advance: undefined,
    payOn: undefined,
  });
  expect(next.values.payDate).toBe(client.date);
  expect(preview("5.625").patch.personal?.advance?.amount).toBe(5625n);
  expect(preview("5.626").result).toBeNull();
  expect(preview("5.6251").result).toBeNull();
  const blocked = { ...l, transactions: [{ ...client, rate: undefined }] };
  expect(
    formPreview(blocked, plan, ["price"], { price: "325" }).result?.blocked,
  ).toBeTruthy();
});
