import { expect, test } from "vitest";
import {
  actionSchema,
  previewAction,
  type FinanceAction,
} from "../src/lib/agent-actions";
import { sample } from "../src/lib/ledger";
import { original } from "../src/lib/scenarios";
import type { Transaction } from "../src/lib/transactions";

const today = "2027-04-10";
const add = {
  type: "add",
  label: "Groceries",
  amount: "42.10",
  kind: "expense",
  date: "today",
  status: "settled",
} as const;
const question = "I spent $42.10 on Groceries today";
const payment: Transaction = {
  id: "p",
  label: "Acme",
  date: "2027-04-12",
  amount: 240000n,
  currency: "USD",
  kind: "invoice",
  status: "planned",
  source: "Import",
};
const renewal: Transaction = {
  ...payment,
  id: "s",
  label: "Cloud",
  amount: -25000n,
  kind: "subscription",
};
const ledger = {
  ...sample("Personal"),
  opening: 100000n,
  reserve: 80000n,
  transactions: [payment, renewal],
};
const plan = original(ledger);
const propose = (action: FinanceAction, text: string) =>
  previewAction(ledger, plan, action, text, today);

test("proposals are previews only, signed once in native minor units and reflected in the forecast", () => {
  const before = structuredClone({ ledger, plan });
  const preview = propose(add, question);
  expect(preview).toMatchObject({
    ledgerPatch: {
      transactions: [
        payment,
        renewal,
        {
          date: today,
          label: add.label,
          status: "settled",
          amount: -4210n,
          currency: "USD",
        },
      ],
    },
    forecast: { final: 310790n },
  });
  expect(
    propose(
      { ...add, label: "Salary", kind: "income", amount: "1250" },
      "Received $1,250 Salary today",
    ),
  ).toMatchObject({ forecast: { final: 440000n } });
  expect(
    propose(
      { ...add, kind: "bill", status: "planned", date: "2027-04-20" },
      "Add Groceries bill $42.10 on April 20, 2027",
    ),
  ).toMatchObject({ forecast: { final: 310790n } });
  expect({ ledger, plan }).toEqual(before);
});
test("the model cannot invent a price, source name, currency, settlement, status or date", () => {
  for (const candidate of [
    { ...add, amount: "42" },
    { ...add, label: "Coffee" },
    { ...add, label: "Groc" },
    { ...add, kind: "income" as const },
    { ...add, date: "2027-04-11" },
    { ...add, currency: "CAD" },
    { ...add, amount: "4210" },
  ])
    expect(propose(candidate, question)).toHaveProperty("error");
  for (const text of [
    "I spent $42.10 on Groceries",
    "Log $42.10 on Groceries today",
    "I spent $42.10 or $43 on Groceries today",
    "I spent ₹42.10 on Groceries today",
    "Don't log $42.10 spent on Groceries today",
    "I spent $42.101 on Groceries today",
    "I spent $42.10k on Groceries today",
    "I spent 42.10 cents on Groceries today",
  ])
    expect(propose(add, text)).toHaveProperty("error");
  for (const candidate of [
    { ...add, label: "<img>" },
    { ...add, source: "Bank" },
    { ...add, amount: "-20" },
    { ...add, amount: 20 },
    { ...add, date: "2027-04-31" },
    { ...add, settlement: 1 },
    { ...add, accountId: "other" },
    { type: "delete" },
    { type: "delay", days: 3, date: today },
  ])
    expect(actionSchema.safeParse(candidate).success).toBe(false);
});

test("tomorrow and yesterday are resolved by the local calendar", () => {
  expect(
    propose(
      { ...add, date: "2027-04-09" },
      "I spent $42.10 on Groceries yesterday",
    ),
  ).toHaveProperty("ledgerPatch");
  expect(
    propose(
      { ...add, status: "planned", date: "2027-04-11" },
      "Add Groceries $42.10 tomorrow",
    ),
  ).toHaveProperty("ledgerPatch");
  expect(
    propose(
      { ...add, date: "2027-04-08" },
      "I spent $42.10 on Groceries yesterday",
    ),
  ).toHaveProperty("error");
});
test("reserve changes require one explicit absolute value and respect currency precision", () => {
  const reserve = { type: "reserve", amount: "850" } as const;
  expect(propose(reserve, "Set my reserve to $850")).toMatchObject({
    ledgerPatch: { reserve: 85000n },
    forecast: { gap: 10000n },
  });
  for (const text of [
    "Should I have $850?",
    "What if I set my reserve to $850?",
    "Set my reserve to $8,500",
    "Set my reserve to -$850",
    "Set reserve to 850%",
    "Set reserve to €850",
    "Raise my reserve by $850",
  ])
    expect(propose(reserve, text)).toHaveProperty("error");
  for (const [code, text, amount] of [
    ["KWD", "1.025", 1025n],
    ["JPY", "15", 15n],
    ["INR", "120000", 12000000n],
  ] as const) {
    const account = { ...sample("Personal"), accountCurrency: code };
    const proposal = previewAction(
      account,
      original(account),
      { type: "reserve", amount: text, currency: code },
      "Set reserve to " + code + " " + (code === "INR" ? "1,20,000" : text),
    );
    expect(proposal).toMatchObject({ ledgerPatch: { reserve: amount } });
  }
  expect(ledger.reserve).toBe(80000n);
});
test("only one planned subscription may change in the plan, with no merchant change", () => {
  const response = propose({ type: "skip", label: "Cloud" }, "Skip Cloud");
  expect(response).toMatchObject({
    planPatch: { personal: { skipped: ["s"] } },
    forecast: { final: 340000n },
  });
  const skipped = { ...plan, personal: { skipped: ["s"] } };
  expect(
    previewAction(
      ledger,
      skipped,
      { type: "restore", label: "Cloud" },
      "Restore Cloud",
    ),
  ).toMatchObject({
    planPatch: { personal: { skipped: [] } },
    forecast: { final: 315000n },
  });
  for (const row of [
    { ...renewal, kind: "bill" as const },
    { ...renewal, status: "settled" as const },
    { ...renewal, transferCandidate: true },
  ])
    expect(
      previewAction(
        { ...ledger, transactions: [row] },
        plan,
        { type: "skip", label: "Cloud" },
        "Skip Cloud",
      ),
    ).toHaveProperty("error");
  expect(ledger.transactions).toEqual([payment, renewal]);
});
test("receipt delays require matching dates or durations, and preserve the existing plan", () => {
  expect(
    propose({ type: "delay", days: 14 }, "What if Acme pays two weeks late?"),
  ).toMatchObject({
    planPatch: { personal: { paymentId: "p", payOn: "2027-04-26" } },
  });
  expect(
    propose(
      { type: "delay", date: "2027-04-19", label: "Acme" },
      "Delay Acme to 2027-04-19",
    ),
  ).toMatchObject({ planPatch: { personal: { payOn: "2027-04-19" } } });
  expect(
    propose({ type: "delay", days: 7 }, "What if the payment is 2 days late?"),
  ).toHaveProperty("error");
  expect(
    propose({ type: "delay", days: 5 }, "Delay by 1.5 days"),
  ).toHaveProperty("error");
  expect(
    propose({ type: "delay", date: "2027-04-19" }, "Delay the payment"),
  ).toHaveProperty("error");
  expect(
    previewAction(
      { ...ledger, transactions: [payment, { ...payment, id: "q" }] },
      plan,
      { type: "delay", days: 2 },
      "Delay by 2 days",
    ),
  ).toHaveProperty("error");
  expect(plan.personal).toEqual({});
});
test("sample scenarios stay local and respect their currency and purchase lock", () => {
  const studio = sample();
  const start = original(studio);
  expect(
    previewAction(
      studio,
      start,
      { type: "delay", days: 14 },
      "What if my invoice comes 14 days later?",
    ),
  ).toMatchObject({ planPatch: { invoice: 19 }, forecast: { gap: 110000n } });
  const purchase = {
    type: "purchase",
    amount: "15000",
    date: "2027-03-09",
  } as const;
  const q = "Test buying a ¥15,000 camera on March 9";
  expect(previewAction(studio, start, purchase, q)).toMatchObject({
    planPatch: { price: 15000n, purchase: 9 },
  });
  expect(
    previewAction(studio, { ...start, locked: true }, purchase, q),
  ).toHaveProperty("error");
  expect(previewAction(studio, start, add, question, today)).toHaveProperty(
    "error",
  );
  expect(
    propose({ type: "purchase", amount: "50" }, "Could I spend $50?"),
  ).toHaveProperty("error");
  expect(
    propose(
      { type: "purchase", amount: "50", date: today },
      "Could I spend $50 today?",
    ),
  ).toMatchObject({
    planPatch: { price: 5000n, personal: { spendOn: today } },
  });
});
