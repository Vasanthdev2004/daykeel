import { expect, test } from "vitest";
import { interpret } from "../src/lib/instructions";
import { sample, type Ledger } from "../src/lib/ledger";
import { layout } from "../src/lib/layout-language";
import { original, type Scenario } from "../src/lib/scenarios";
import { ask, previewDecision, workspace } from "../src/lib/tools";
import type { Transaction } from "../src/lib/transactions";

const studio = sample();
const late = { ...original(studio), invoice: 19, early: 100000n };
const locked = { ...late, locked: true };
const counter = layout("counter");

test("an incremental response binds the same offer in preview and on commit", () => {
  const current = {
    ...workspace("Studio").tools[0],
    generated: true,
    plan: locked,
    code: layout("split"),
  };
  const question =
    "My client can only send €873 early. What can I spend on the camera?";
  const patch =
    'root = Decision([verdict, counter, chart])\ncounter = Counteroffer("purchase")';
  const next = ask(current, question, patch, studio);
  expect(next?.plan).toEqual({
    ...locked,
    early: 87300n,
    cap: 87300n,
    offerBase: { price: locked.price },
  });
  expect(next?.code).toBe(counter);
  expect(previewDecision(current, question, patch, studio)).toEqual(next);
  expect(
    ask(current, question, patch.replace('"purchase"', "873"), studio),
  ).toBeNull();
  expect(ask(current, question.replace("€", "$"), patch, studio)).toBeNull();
  expect(current.plan).toEqual(locked);
});

test("a counteroffer replaces the advance but keeps the original purchase and locks", () => {
  const offer = interpret(
    "They can only do €900. I can change cameras. What’s my budget?",
    counter,
    locked,
    studio,
  )!;
  expect(offer).toEqual({ ...locked, cap: 90000n, early: 90000n });
  expect(
    interpret("What if they can do €1,200?", counter, offer, studio),
  ).toMatchObject({ cap: 120000n, early: 120000n });
  expect(
    interpret("What can I spend with that advance?", counter, offer, studio),
  ).toEqual(offer);
  expect(
    interpret(
      "My client can pay €873 early. Keep March 8 and find a cheaper camera",
      counter,
      late,
      studio,
    ),
  ).toEqual({ ...locked, cap: 87300n, early: 87300n });
  expect(
    interpret(
      "How much can I spend with a €912.15 advance?",
      counter,
      offer,
      studio,
    ),
  ).toEqual({ ...locked, cap: 91215n, early: 91215n });
  expect(
    interpret(
      "The client can't pay more than €900 by March 11.",
      counter,
      late,
      studio,
    ),
  ).toEqual({ ...late, cap: 90000n, early: 90000n });
  expect(
    interpret("The client offers €0 early.", counter, late, studio),
  ).toEqual({ ...late, cap: 0n, early: 0n });
  expect(
    interpret(
      "They only offered €900. Show a cheaper camera.",
      counter,
      late,
      studio,
    ),
  ).toEqual({ ...late, cap: 90000n, early: 90000n });
  expect(
    interpret(
      "The client offers €900 early.",
      counter,
      original(studio),
      studio,
    ),
  ).toBeNull();
  expect(locked).toMatchObject({ price: 180000n, early: 100000n, cap: null });
});

test("no mixed offers, unsupported dates or misbound purchase prices", () => {
  for (const question of [
    "They can only pay €900. Keep March 9.",
    "They can only pay €900 on March 12.",
    "They can only pay €900 two days early.",
    "They can only pay €900. Move the invoice to March 20.",
    "They can only pay €900. Unlock the camera.",
    "They offered €900 and can pay €800 upfront.",
    "They can only pay €900 or €950.",
    "They can pay €900. I can spend ¥120,000.",
    "Can I spend €900 with my advance?",
    "I can pay €900 for a camera.",
    "I can spend up to €900 with the advance.",
    "They can only do USD €900.",
    "They can only send €900 less.",
    "They can only send an extra €900.",
    "They can pay €900 early. Rent is moved to March 11.",
    "They can only pay $900 early.",
    "The advance is ¥900.",
    "They can only pay €900.005.",
    "They can only pay €3,000.01.",
    "They can only pay −€900.",
    "The reserve is €900. Show a counteroffer.",
  ])
    expect(interpret(question, counter, locked, studio), question).toBeNull();
});

const fee: Transaction = {
  id: "fee",
  label: "Acme invoice",
  kind: "invoice",
  status: "planned",
  date: "2027-05-18",
  amount: 6000000n,
  currency: "INR",
  source: "Manual",
};
const rent: Transaction = {
  ...fee,
  id: "bill",
  label: "Rent",
  kind: "bill",
  date: "2027-05-10",
  amount: -2500000n,
};
const ledger: Ledger = {
  ...sample("Personal"),
  opening: 5000000n,
  reserve: 1500000n,
  accountCurrency: "INR",
  transactions: [fee, rent],
};
const plan: Scenario = {
  ...original(ledger),
  price: 3000000n,
  personal: { spendOn: "2027-05-07", payOn: "2027-05-19", paymentId: fee.id },
};

test("personal binds the selected receipt to the solved date or an existing advance date", () => {
  const next = interpret(
    "They can only do ₹12,000. What's my budget?",
    counter,
    plan,
    ledger,
  )!;
  expect(next).toEqual({
    ...plan,
    personal: {
      ...plan.personal,
      advance: { amount: 1200000n, date: "2027-05-09" },
    },
  });
  expect(
    interpret("What can I spend with this offer?", counter, next, ledger),
  ).toEqual(next);
  expect(
    interpret(
      "With a ₹12,000 advance, what's my budget?",
      counter,
      plan,
      ledger,
    ),
  ).toEqual(next);
  const current = {
    ...plan,
    personal: {
      ...plan.personal,
      advance: { amount: 1000000n, date: "2027-05-08" },
    },
  };
  expect(
    interpret("Acme can pay ₹12,000 early by May 8.", counter, current, ledger),
  ).toEqual({
    ...plan,
    personal: {
      ...plan.personal,
      advance: { amount: 1200000n, date: "2027-05-08" },
    },
  });
  expect(
    interpret("Acme can pay ₹12,000 by May 9.", counter, current, ledger),
  ).toBeNull();
  expect(
    interpret("Acme can pay ₹60,001.", counter, current, ledger),
  ).toBeNull();
  expect(
    interpret("Unknown can pay ₹12,000.", counter, current, ledger),
  ).toBeNull();
  const zero = interpret("Client can pay ₹0 early.", counter, current, ledger)!;
  expect(zero.personal?.advance).toBeUndefined();
  expect(zero.offerBase).toEqual({ price: plan.price, date: "2027-05-08" });
  const another = interpret(
    "Client can pay ₹8,000 early.",
    counter,
    { ...zero, price: 100n },
    ledger,
  )!;
  expect(another.personal?.advance).toEqual({
    amount: 800000n,
    date: "2027-05-08",
  });
  expect(plan.personal?.advance).toBeUndefined();
});

test("personal only uses one eligible receipt and the receipt's own currency", () => {
  const q = "My client can pay ₹12,000 early. What can I afford?";
  const second = { ...fee, id: "other", label: "Delta invoice" };
  const many = { ...ledger, transactions: [fee, rent, second] };
  const unselected = { ...plan, personal: { spendOn: "2027-05-07" } };
  expect(interpret(q, counter, unselected, many)).toBeNull();
  expect(interpret(q, counter, unselected, ledger)?.personal?.paymentId).toBe(
    fee.id,
  );
  expect(
    interpret("Show my counteroffer.", counter, unselected, ledger)?.personal,
  ).toEqual({ spendOn: "2027-05-07", paymentId: fee.id });
  expect(interpret("Delta can pay ₹12,000.", counter, plan, many)).toBeNull();
  expect(
    interpret(
      q,
      counter,
      {
        ...plan,
        personal: {
          ...plan.personal,
          planning: { leave: { start: "2027-05-17", end: "2027-05-20" } },
        },
      },
      ledger,
    ),
  ).toBeNull();
  expect(interpret(q, counter, { ...plan, price: 0n }, ledger)).toBeNull();
  for (const excluded of [
    { ...fee, transferId: "transfer" },
    { ...fee, transferCandidate: true },
    { ...fee, status: "settled" as const },
  ])
    expect(
      interpret(q, counter, plan, {
        ...ledger,
        transactions: [excluded, rent, second],
      }),
    ).toBeNull();
  const foreign = {
    ...ledger,
    transactions: [{ ...fee, currency: "EUR", rate: "100" }, rent],
  };
  expect(interpret(q, counter, plan, foreign)).toBeNull();
  expect(
    interpret("Client can pay €120 early.", counter, plan, foreign)?.personal
      ?.advance?.amount,
  ).toBe(12000n);
});
