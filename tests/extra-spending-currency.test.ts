import { expect, test, vi } from "vitest";
import {
  loadChat,
  rerunTools,
  runTools,
  saveChat,
  type AgentTurn,
} from "../src/lib/agent";
import { extraSpending } from "../src/lib/agent-queries";
import { extraSpendingRequest } from "../src/lib/instructions";
import { sample } from "../src/lib/ledger";
import { settle } from "../src/lib/money";
import { original } from "../src/lib/scenarios";
import { sampleDebitLimit } from "../src/lib/solver";
import { initial } from "../src/lib/tools";

const ledger = { ...sample(), renewal: true };
const plan = {
  ...original(ledger),
  price: 130500n,
  locked: true,
  early: 90000n,
  cap: 90000n,
  invoice: 19,
  basket: [{ name: "Supplies", amount: 24995n, date: "2027-03-20" }],
};
const day = "2027-03-20";
const question = "How many extra EUR can I spend on March 20?";
const ask = (
  text: string,
  previous?: { extraSpendDate?: string | null; extraSpendCurrency?: string },
) => extraSpendingRequest(text, "2027-03-01", previous);

test("euro spending uses the largest debit that leaves the protected USD balance", () => {
  const answer = extraSpending(ledger, plan, day, "EUR");
  expect(answer.summary).toContain("€1,872.77 extra on Mar 20, 2027");
  expect(answer.facts[0]).toMatchObject({ value: "€1,872.77", detail: day });
  expect(answer.facts).toContainEqual(
    expect.objectContaining({
      value: "$2,060.05",
      detail: expect.stringContaining("1 EUR = 1.10 USD"),
    }),
  );
  expect(286005n - settle(187277n, "EUR", ledger.rates)!).toBe(ledger.reserve);
  expect(286005n - settle(187278n, "EUR", ledger.rates)!).toBe(
    ledger.reserve - 1n,
  );
  expect(extraSpending(ledger, plan, "2027-03-19", "EUR").facts[0].value).toBe(
    "€0",
  );
  expect(extraSpending(ledger, plan, day).facts[0].value).toBe("$2,060.05");
});

test("a half-cent debit rounds up and a whole-yen debit uses the inverse quote", () => {
  // Five euro cents would debit six USD cents at 1.10.
  expect(sampleDebitLimit(5n, "EUR", ledger.rates)).toBe(4n);
  expect(sampleDebitLimit(5n, "EUR", { ...ledger.rates, eur: "0" })).toBeNull();
  expect(extraSpending(ledger, plan, day, "JPY").facts[0].value).toBe(
    "¥309,008",
  );
  expect(settle(309008n, "JPY", ledger.rates)).toBe(206005n);
  expect(settle(309009n, "JPY", ledger.rates)).toBe(206006n);
});

test("currency belongs to the spending question, never the reserve or a count of days", () => {
  for (const q of [
    question,
    "How many euros can I spend on March 20 while keeping my $800 reserve?",
    "How much extra EUR can I spend on March 20?",
    "How much can I spend on March 20 in euros?",
    "How many extra € can I spend on March 20?",
  ])
    expect(ask(q)).toEqual({ date: day, currency: "EUR" });
  expect(
    ask("How much can I spend on March 20 with a €500 reserve?")?.currency,
  ).toBeUndefined();
  expect(ask("How many extra EUR did I spend on March 20?")).toBeUndefined();
  expect(
    ask("How many days can I spend abroad starting March 20?"),
  ).toBeUndefined();
});

test("US dollars and USD select the same dated spending limit", () => {
  const expected = { date: "2027-03-12", currency: "USD" };
  for (const unit of ["USD", "US dollars", "U.S. dollars"]) {
    expect(ask(`How many extra ${unit} can I spend on March 12?`)).toEqual(
      expected,
    );
    expect(ask(`How much can I spend on March 12 in ${unit}?`)).toEqual(
      expected,
    );
    expect(ask(`In ${unit}?`, { extraSpendDate: expected.date })).toEqual(
      expected,
    );
  }
});

test("follow-ups retain the requested currency, including a pending date", () => {
  const previous = { extraSpendDate: day, extraSpendCurrency: "EUR" };
  expect(ask("What about March 19?", previous)).toEqual({
    date: "2027-03-19",
    currency: "EUR",
  });
  expect(ask("In USD?", previous)).toEqual({ date: day, currency: "USD" });
  expect(ask("What about euros?", previous)).toEqual({
    date: day,
    currency: "EUR",
  });
  expect(ask("March 12 in USD?", previous)).toEqual({
    date: "2027-03-12",
    currency: "USD",
  });
  expect(
    ask("How many extra euros can I spend on March 12 or March 20?"),
  ).toEqual({ date: null, currency: "EUR" });
  expect(ask("March 20", { ...previous, extraSpendDate: null })).toEqual({
    date: day,
    currency: "EUR",
  });
  expect(
    ask("How much can I spend on March 20?", previous)?.currency,
  ).toBeUndefined();
});

test("a missing pair or a personal account never borrows sample exchange rates", () => {
  const gbp = extraSpending(ledger, plan, day, "GBP");
  expect(gbp.summary).toMatch(/GBP.*USD.*rate|rate.*GBP.*USD/);
  expect(gbp.summary).not.toContain("£");
  const personal = { ...sample("Personal"), opening: 100000n, reserve: 10000n };
  const answer = extraSpending(personal, original(personal), day, "EUR");
  expect(answer.summary).toMatch(/EUR.*USD.*rate|rate.*EUR.*USD/);
  expect(answer.summary).not.toContain("€");
  const native = { ...personal, accountCurrency: "EUR" };
  expect(
    extraSpending(native, original(native), day, "EUR").facts[0].value,
  ).toBe("€900");
});

test("saved answers keep the original unit and refresh at the current rate", () => {
  const book = initial();
  book.Studio.ledger = ledger;
  const request = { tools: ["budget" as const] };
  const results = runTools(book, plan, request, day, "EUR");
  const item: AgentTurn = {
    id: "fx",
    day,
    question,
    plan: request,
    text: "Kept the plan.",
    revision: 0,
    extraSpendDate: day,
    extraSpendCurrency: "EUR",
    results,
  };
  let raw = "";
  vi.stubGlobal("localStorage", {
    getItem: () => raw,
    setItem: (_key: string, s: string) => {
      raw = s;
    },
  });
  try {
    saveChat("fx", [item]);
    const [saved] = loadChat("fx");
    expect(saved.extraSpendCurrency).toBe("EUR");
    expect(rerunTools(book, plan, saved)).toEqual(results);
    const legacy = { ...item, results: runTools(book, plan, request, day) };
    delete legacy.extraSpendCurrency;
    saveChat("fx", [legacy]);
    const [old] = loadChat("fx");
    expect(old.results[0].facts[0].value).toBe("$2,060.05");
    expect(rerunTools(book, plan, old)).toEqual(results);
    book.Studio.ledger = { ...ledger, rates: { ...ledger.rates, eur: "1.20" } };
    const [updated] = rerunTools(book, plan, saved);
    expect(updated.facts[0].value).toBe("€1,950.04");
  } finally {
    vi.unstubAllGlobals();
  }
});
