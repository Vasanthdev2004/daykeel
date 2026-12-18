import { afterEach, expect, test, vi } from "vitest";
import {
  changeReview,
  clearAgentReviews,
  loadReviews,
  nextReviewDate,
  reviewDay,
  reviewScope,
  runReviews,
  saveReviews,
  type AgentReviewRequest,
  type ReviewSchedule,
} from "../src/lib/agent-reviews";
import { initial, workspace } from "../src/lib/tools";
import type { Transaction } from "../src/lib/transactions";

afterEach(() => vi.unstubAllGlobals());

const bill: Transaction = {
  id: "bill",
  date: "2027-02-11",
  label: "Private vendor",
  amount: -125000n,
  currency: "USD",
  kind: "bill",
  status: "planned",
  source: "Imported row",
};
const start = "2027-01-31";
const scope = reviewScope(initial().Personal.ledger);
function schedule(
  topic: AgentReviewRequest["topic"],
  frequency: AgentReviewRequest["frequency"] = "daily",
  id = scope,
  existing: ReviewSchedule[] = [],
) {
  return changeReview(
    existing,
    id,
    { type: "schedule", topic, frequency },
    start,
  );
}

test("calendar dates stay local and a short February keeps the original monthly anchor", () => {
  expect(reviewDay(new Date(2027, 0, 31, 0, 5))).toBe(start);
  const rules = schedule("cashflow", "monthly");
  expect(nextReviewDate(rules[0])).toBe("2027-02-28");
  const book = initial();
  const due = runReviews(rules, book, "2027-02-28");
  expect(due.changed).toBe(true);
  expect(nextReviewDate(due.rules[0])).toBe("2027-03-31");
  expect(
    nextReviewDate({
      ...rules[0],
      started: "2028-01-31",
      checked: "2028-01-31",
    }),
  ).toBe("2028-02-29");
  expect(nextReviewDate(runReviews(rules, book, "2027-03-13").rules[0])).toBe(
    "2027-03-31",
  );
});

test("catch-up creates one unread result, preserves the original weekday and can be marked read or disabled", () => {
  const book = initial();
  const weekly = schedule("audit", "weekly");
  const before = runReviews(weekly, book, "2027-02-06");
  expect(before.changed).toBe(false);
  expect(before.rules[0].unread).toBe(false);
  const resumed = runReviews(before.rules, book, "2027-02-23");
  expect(resumed.reports).toHaveLength(1);
  expect(resumed.rules[0]).toMatchObject({
    unread: true,
    checked: "2027-02-23",
  });
  expect(nextReviewDate(resumed.rules[0])).toBe("2027-02-28");
  const read = changeReview(
    resumed.rules,
    scope,
    { type: "read", topic: "audit" },
    resumed.today,
  );
  const sameDay = runReviews(read, book, resumed.today);
  expect(sameDay.changed).toBe(false);
  expect(sameDay.rules[0].unread).toBe(false);
  expect(runReviews(read, book, "2027-02-28").rules[0].unread).toBe(true);
  const disabled = changeReview(
    read,
    scope,
    { type: "disable", topic: "audit" },
    resumed.today,
  );
  expect(runReviews(disabled, book, "2028-01-01").reports).toHaveLength(0);
});

test("the scheduler checks each workspace independently and never uses another account or phone's pairing", () => {
  const book = initial();
  const other = workspace("Personal");
  other.ledger.accountId = "second";
  other.ledger.transactions = [bill, { ...bill, id: "copy" }];
  book.otherAccounts = [other];
  const local = schedule("audit");
  const second = schedule("audit", "daily", reviewScope(other.ledger), local);
  const paired = schedule(
    "audit",
    "daily",
    reviewScope(other.ledger, true),
    second,
  );
  const studio = schedule(
    "cashflow",
    "daily",
    reviewScope(book.Studio.ledger),
    paired,
  );
  const updated = schedule("audit", "monthly", scope, studio);
  expect(updated).toHaveLength(4);
  const result = runReviews(updated, book, "2027-02-01");
  expect(result.reports).toHaveLength(3);
  const find = (id: string) =>
    result.reports.find((r) => r.schedule.scope === id)!;
  expect(find(scope).schedule.unread).toBe(false);
  expect(find(scope).answer.facts).toEqual([]);
  expect(find(reviewScope(other.ledger)).answer.facts[0].label).toContain(
    "Possible duplicate",
  );
  expect(find(reviewScope(book.Studio.ledger)).answer.facts).toContainEqual(
    expect.objectContaining({ value: "$3,000" }),
  );
  expect(result.rules.filter((r) => r.unread)).toHaveLength(2);
  const phone = runReviews(result.rules, book, "2027-02-01", true);
  expect(phone.reports).toHaveLength(1);
  expect(phone.reports[0].schedule.scope).toBe(reviewScope(other.ledger, true));
});

test("bills separate possible renewals from planned foreign payments and ignore transfers", () => {
  const book = initial();
  book.Personal.ledger.transactions = [
    bill,
    {
      ...bill,
      id: "renewal",
      amount: -12005n,
      currency: "KWD",
      label: "Software",
      kind: "subscription",
    },
    { ...bill, id: "transfer", label: "Own transfer", transferId: "pair" },
    {
      ...bill,
      id: "candidate",
      label: "Possible transfer",
      transferCandidate: true,
    },
    {
      ...bill,
      id: "prior",
      label: "Hosting",
      kind: "subscription",
      date: "2027-01-20",
      status: "settled",
    },
  ];
  const before = structuredClone(book);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const result = runReviews(schedule("subscriptions"), book, "2027-02-03");
  expect(result.reports[0].answer.facts).toMatchObject([
    { label: "Private vendor", value: "$1,250" },
    { label: "Software", value: "KWD 12.005" },
    { label: "Hosting", detail: expect.stringContaining("Possible renewal") },
  ]);
  expect(book).toEqual(before);
  expect(fetch).not.toHaveBeenCalled();
});

test("reload catches up from schedule metadata without persisting account names, facts or ledger details", () => {
  const data = new Map<string, string>([["what-if.demo.v1", "untouched"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  const book = initial();
  book.Personal.ledger.accountName = "Private account";
  book.Personal.ledger.transactions = [bill];
  saveReviews(schedule("cashflow"));
  const result = runReviews(loadReviews(), book, "2027-02-05");
  expect(result.reports[0].answer.summary).toContain("$1,250");
  saveReviews(result.rules);
  expect(loadReviews()).toEqual([
    {
      scope,
      topic: "cashflow",
      frequency: "daily",
      started: start,
      checked: "2027-02-05",
      unread: true,
    },
  ]);
  expect(() =>
    saveReviews([{ ...result.rules[0], ...{ summary: "secret" } }]),
  ).toThrow();
  expect(JSON.stringify([...data])).not.toMatch(
    /Private|summary|1,250|125000|2027-02-11/,
  );
  clearAgentReviews();
  expect(loadReviews()).toEqual([]);
  expect([...data]).toEqual([["what-if.demo.v1", "untouched"]]);
});
