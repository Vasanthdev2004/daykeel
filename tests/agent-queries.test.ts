import { expect, test } from "vitest";
import {
  extraSpending,
  queryFinance,
  type FinanceAnswer,
  type FinanceTool,
} from "../src/lib/agent-queries";
import { extraSpendingDate } from "../src/lib/instructions";
import { sample, type Ledger } from "../src/lib/ledger";
import { original, setClientLimit } from "../src/lib/scenarios";
import { initial, workspace } from "../src/lib/tools";
import type { Transaction } from "../src/lib/transactions";

const tools: FinanceTool[] = [
  "overview",
  "cashflow",
  "spending",
  "income",
  "subscriptions",
  "budget",
  "audit",
  "accounts",
  "payments",
  "goals",
];
const fact = (report: FinanceAnswer, label: string) =>
  report.facts.find((f) => f.label === label);
const studio = sample();
const late = { ...original(studio), invoice: 19 };
function charge(
  id: string,
  date: string,
  amount: bigint,
  patch: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    date,
    amount,
    currency: "INR",
    label: "Cloud storage",
    kind: "expense",
    status: "settled",
    source: "Statement row " + id,
    ...patch,
  };
}
function personal(...transactions: Transaction[]): Ledger {
  return {
    ...sample("Personal"),
    accountCurrency: "INR",
    opening: 100000n,
    reserve: 30000n,
    transactions,
  };
}

test("every read is display-ready, scoped to a ledger and leaves the decision and source untouched", () => {
  for (const ledger of [studio, sample("Household"), personal()]) {
    const plan = original(ledger);
    const before = structuredClone({ ledger, plan });
    for (const tool of tools) {
      const answer = queryFinance(ledger, plan, tool);
      expect(JSON.parse(JSON.stringify(answer))).toEqual(answer);
      expect(answer.summary).toBeTruthy();
      expect(answer.suggestions.length).toBeGreaterThan(0);
      expect(answer.facts.length).toBeLessThanOrEqual(8);
      if (ledger.space === "Personal")
        expect(JSON.stringify(answer)).not.toMatch(
          /Camera|Laptop|March|2027|€/,
        );
    }
    expect({ ledger, plan }).toEqual(before);
  }
});

test("sample cash flow, split and purchase boundary come from the selected scenario", () => {
  const cash = queryFinance(studio, late, "cashflow", "2027-03");
  expect(cash.summary).toContain("2027-03-12");
  expect(cash.summary).toContain("$1,100");
  expect(fact(cash, "Lowest balance")).toMatchObject({
    value: "−$300",
    detail: "2027-03-12 · Rent",
  });
  expect(fact(cash, "Projected closing balance")?.value).toBe("$3,000");
  const split = queryFinance(studio, late, "payments");
  expect(fact(split, "Minimum advance")).toMatchObject({
    value: "€1,000",
    detail: expect.stringContaining("2027-03-11"),
  });
  expect(fact(split, "Remainder")).toMatchObject({
    value: "€2,000",
    detail: "2027-03-19",
  });
  expect(queryFinance(studio, late, "budget").summary).toContain("¥15,000");
  const budget = queryFinance(
    studio,
    { ...late, early: 90000n, cap: 90000n },
    "budget",
  );
  expect(budget.summary).toContain("¥163,500");
  expect(fact(budget, "At ¥163,501")?.value).toBe("$799.99");
  expect(
    queryFinance(
      { ...studio, renewal: true },
      { ...late, early: 90000n, cap: 90000n },
      "budget",
    ).summary,
  ).toContain("¥130,500");
});

test("additional spending keeps the camera in the forecast and respects the requested day", () => {
  const date = "2027-03-12";
  const result = extraSpending(studio, late, date);
  expect(result.summary).toContain("$0 extra on Mar 12, 2027");
  expect(result.summary).toContain("$1,100 below");
  expect(result.facts[1]).toMatchObject({
    value: "−$300",
    detail: "2027-03-12 · Rent",
    target: { kind: "day", day: 12 },
  });
  expect(extraSpending(studio, original(studio), date).summary).toContain(
    "$2,200 extra",
  );
  // A future bill still matters on a day without a posting. A planned
  // receipt can't pay a debit until the day after it lands.
  for (const day of ["10", "12", "19"]) {
    expect(extraSpending(studio, late, "2027-03-" + day).facts[0].value).toBe(
      "$0",
    );
  }
  const recovered = extraSpending(studio, late, "2027-03-20");
  expect(recovered.facts[0].value).toBe("$2,200");
  expect(recovered.summary).toContain("earlier shortfall");
  expect(extraSpending(studio, late, "2027-04-12").facts).toEqual([]);
});

test("a dated spending limit includes settled cash, pending bills, baskets and future months", () => {
  const date = "2027-03-12";
  const ledger = personal(
    charge("receipt", date, 12000n, { kind: "income" }),
    charge("rent", "2027-04-02", -65000n, { kind: "bill", status: "planned" }),
  );
  const plan = {
    ...original(ledger),
    basket: [{ name: "Lamp", amount: 16999n, date: "2027-04-01" }],
  };
  const result = extraSpending(ledger, plan, date);
  expect(result.facts[0].value).toBe("₹0.01");
  expect(result.facts[1].detail).toContain("2027-04-02");
  const pending = personal(
    charge("pending", date, 50000n, { status: "planned", kind: "income" }),
  );
  expect(extraSpending(pending, original(pending), date).facts[0].value).toBe(
    "₹700",
  );
  pending.transactions[0].status = "settled";
  expect(extraSpending(pending, original(pending), date).facts[0].value).toBe(
    "₹1,200",
  );
  ledger.transactions.push(
    charge("foreign", "2027-05-01", -300n, { currency: "EUR" }),
  );
  expect(extraSpending(ledger, plan, date).summary).toContain(
    "rate is missing",
  );
});

test("dated spending reads recognize explicit dates and leave purchase edits and history alone", () => {
  const date = (q: string) => extraSpendingDate(q, "2027-03-01");
  for (const question of [
    "How much extra could I spend on March 12?",
    "How much extra USD can I spend on March 12?",
    "How many extra USD can I spend on March 12?",
    "How many more dollars can I spend on March 12?",
    "How many INR can I spend on March 12?",
    "On 12th March, how much more can I spend?",
    "What's safe to spend on Mar. 12, 2027?",
    "How much can I spend on 2027-03-12 while keeping my reserve?",
  ])
    expect(date(question)).toBe("2027-03-12");
  expect(date("How much extra can I spend tomorrow?")).toBe("2027-03-02");
  expect(date("How much can I spend on February 30?")).toBeNull();
  expect(date("How much can I spend on March 12 or March 13?")).toBeNull();
  expect(date("How much did I spend on March 12?")).toBeUndefined();
  expect(date("How many extra USD did I spend on March 12?")).toBeUndefined();
  expect(
    date("How many days can I spend abroad starting March 12?"),
  ).toBeUndefined();
  expect(date("Move my purchase to March 12")).toBeUndefined();
  expect(
    date("How much can I spend while keeping my reserve?"),
  ).toBeUndefined();
});

test("monthly cash flow carries prior closing, excludes transfers from activity and preserves foreign settlements", () => {
  const l = personal(
    charge("1", "2027-01-30", -10000n),
    charge("2", "2027-02-02", -1234n, { currency: "KWD", settlement: -31001n }),
    charge("3", "2027-02-03", 100000n, {
      label: "Client",
      kind: "invoice",
      status: "planned",
    }),
    charge("4", "2027-02-04", -30000n, { transferId: "pair" }),
    charge("5", "2027-02-05", 20000n, {
      kind: "income",
      transferCandidate: true,
    }),
    charge("6", "2027-03-01", -5000n, { currency: "EUR" }),
  );
  l.categoryRules = [{ merchant: "Cloud storage", category: "Hosting" }];
  const m = "2027-02";
  const cash = queryFinance(l, original(l), "cashflow", m);
  expect(cash.title).toContain("INR");
  expect(fact(cash, "Opening balance")?.value).toBe("₹900");
  expect(fact(cash, "Spending")?.value).toBe("₹310.01");
  expect(fact(cash, "Income")?.value).toBe("₹1,000");
  expect(fact(cash, "Net transfers")?.value).toBe("−₹100");
  expect(fact(cash, "Projected closing balance")?.value).toBe("₹1,489.99");
  const spending = queryFinance(l, original(l), "spending", m);
  expect(spending.facts).toHaveLength(1);
  expect(spending.facts[0].detail).toMatch(
    /Hosting.*2027-02-02.*KWD 1.234.*Statement row 2/,
  );
  expect(queryFinance(l, original(l), "income", m).facts).toHaveLength(1);
  expect(queryFinance(l, original(l), "cashflow", "2026-10").facts).toEqual([]);
  expect(queryFinance(l, original(l), "cashflow", "2027-13").facts).toEqual([]);
  const blocked = queryFinance(l, original(l), "cashflow");
  expect(blocked.summary).toContain("Cloud storage");
  expect(blocked.facts).toMatchObject([
    { value: "EUR → INR", detail: expect.stringContaining("2027-03-01") },
  ]);
});

test("audit checks original imports and flags comparable charges without including user data in follow-ups", () => {
  const l = personal(
    charge("a", "2027-01-01", -1000n),
    charge("b", "2027-02-01", -1500n),
    charge("c", "2027-02-01", -1500n, { label: " CLOUD  Storage " }),
    charge("d", "2027-02-01", -3000n, { currency: "USD" }),
    charge("e", "2027-02-01", -3000n, { transferCandidate: true }),
  );
  const answer = queryFinance(l, original(l), "audit", "2027-02");
  expect(answer.facts.map((item) => item.label.split(" · ")[0])).toEqual([
    "Spending spike",
    "Possible duplicate",
    "Rate needed",
    "Unmatched transfer",
  ]);
  expect(answer.facts[0].detail).toContain("₹10 on 2027-01-01");
  expect(JSON.stringify(answer.suggestions)).not.toMatch(
    /cloud|statement|2027|INR|₹/i,
  );
});

test("a saved client cap never turns into a proposed request above it", () => {
  const invoice = charge("invoice", "2027-04-19", 240000n, {
    label: "April project",
    kind: "invoice",
    status: "planned",
  });
  const l = personal(
    charge("1", "2027-04-01", -10000n),
    charge("2", "2027-04-12", -125000n, { kind: "bill", status: "planned" }),
    invoice,
  );
  const plan = setClientLimit(original(l), invoice, 50000n);
  const response = queryFinance(l, plan, "payments");
  expect(fact(response, "Client limit")).toMatchObject({
    value: "₹500",
    detail: expect.stringMatching(/2027-04-11.*April project.*₹150 short/),
  });
  expect(fact(response, "Minimum advance")).toBeUndefined();
  expect(plan.personal?.advance).toBeUndefined();
});

test("recurring candidates do not inflate scheduled charges and skipped renewals disappear", () => {
  const l = personal(
    charge("a", "2027-01-31", -1000n),
    charge("b", "2027-02-28", -1000n),
    charge("r", "2027-03-15", -3500n, {
      kind: "subscription",
      label: "Music",
      status: "planned",
    }),
  );
  const answer = queryFinance(l, original(l), "subscriptions", "2027-03");
  expect(answer.summary).toContain("₹35");
  expect(fact(answer, "Cloud storage")?.detail).toContain(
    "Possible renewal on 2027-03-31",
  );
  const skipped = { ...original(l), personal: { skipped: ["r"] } };
  expect(
    fact(queryFinance(l, skipped, "subscriptions", "2027-03"), "Cloud storage")
      ?.detail,
  ).toContain("2027-03-31");
  expect(queryFinance(l, skipped, "cashflow", "2027-03").facts).toEqual([]);
  expect(
    fact(queryFinance(l, skipped, "subscriptions"), "Music"),
  ).toBeUndefined();
});

test("a month filter never silently moves a proposed purchase to a different date", () => {
  const ledger = personal(
    charge("a", "2027-01-31", -1000n),
    charge("b", "2027-02-28", -1000n),
  );
  const plan = original(ledger);
  expect(queryFinance(ledger, plan, "budget", "2027-02").summary).toContain(
    "outside this month",
  );
  const february = { ...plan, personal: { spendOn: "2027-02-14" } };
  expect(queryFinance(ledger, february, "budget", "2027-02").summary).toContain(
    "2027-02-14",
  );
});

test("separate account currencies stay separate and samples never reveal the private account", () => {
  const book = initial();
  book.Personal.ledger = personal(charge("a", "2027-01-01", -15000n));
  const second = workspace("Personal");
  second.ledger = {
    ...sample("Personal"),
    opening: 10000n,
    accountId: "b",
    accountName: "Private account",
    accountCurrency: "JPY",
  };
  book.otherAccounts = [second];
  const l = book.Personal.ledger;
  const answer = queryFinance(l, original(l), "accounts", undefined, book);
  expect(answer.facts.map((item) => item.value)).toEqual(["₹850", "¥10,000"]);
  expect(
    JSON.stringify(queryFinance(studio, late, "accounts", undefined, book)),
  ).not.toContain("Private account");
});

test("planned savings use the actual schedule and indivisible minor units", () => {
  const l = personal();
  const plan = {
    ...original(l),
    personal: {
      planning: {
        savings: { amount: 10001n, start: "2027-01-31", end: "2027-03-31" },
      },
    },
  };
  const answer = queryFinance(l, plan, "goals", "2027-02");
  expect(fact(answer, "Savings target")?.value).toBe("₹100.01");
  expect(fact(answer, "Planned contributions")).toMatchObject({
    value: "₹33.34",
    detail: "First deposit 2027-02-28",
  });
  expect(fact(answer, "Lowest balance")?.value).toBe("₹933.32");
});
