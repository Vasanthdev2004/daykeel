import { z } from "zod";
import {
  queryFinance,
  type FinanceAnswer,
  type FinanceFact,
} from "./agent-queries";
import { formatAmount } from "./currencies";
import type { Ledger } from "./ledger";
import { monthFrom } from "./planning";
import { subscriptions } from "./recurring";
import { entries, original } from "./scenarios";
import type { Store } from "./tools";
import { dateSchema, dayNumber, isoDay } from "./transactions";

import { privateStorage, reviewsKey as key } from "./vault-storage";
export const reviewsCleared = "daykeel:reviews-cleared";
export const topics = ["cashflow", "subscriptions", "audit"] as const;
export const frequencies = ["daily", "weekly", "monthly"] as const;

const scheduleSchema = z.strictObject({
  scope: z.string().min(1).max(100),
  topic: z.enum(topics),
  frequency: z.enum(frequencies),
  started: dateSchema,
  checked: dateSchema,
  unread: z.boolean(),
});
export type ReviewSchedule = z.infer<typeof scheduleSchema>;
export type AgentReviewRequest = Pick<ReviewSchedule, "topic" | "frequency">;

export function reviewScope(ledger: Ledger, paired = false) {
  const account =
    ledger.space === "Personal" ? (ledger.accountId ?? "primary") : "";
  return [paired ? "paired" : "local", ledger.space, account].join(":");
}

// Local calendar days determine due dates. Day-number arithmetic avoids
// shifting a schedule when the UTC offset changes.
export function reviewDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

export function nextReviewDate({
  started,
  checked,
  frequency,
}: Pick<ReviewSchedule, "started" | "checked" | "frequency">) {
  if (frequency === "monthly") {
    const months = (date: string) =>
      Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
    const offset = months(checked) - months(started);
    const current = monthFrom(started, offset);
    return current > checked ? current : monthFrom(started, offset + 1);
  }
  const days = frequency === "weekly" ? 7 : 1;
  const elapsed = dayNumber(checked) - dayNumber(started);
  return isoDay(dayNumber(checked) + days - (elapsed % days));
}

export type ReviewAction =
  | ({ type: "schedule" } & AgentReviewRequest)
  | { type: "disable" | "read"; topic: AgentReviewRequest["topic"] };

export function changeReview(
  rules: ReviewSchedule[],
  scope: string,
  action: ReviewAction,
  today: string,
) {
  const matches = (rule: ReviewSchedule) =>
    rule.scope === scope && rule.topic === action.topic;
  if (action.type === "read")
    return rules.map((rule) =>
      matches(rule) ? { ...rule, unread: false } : rule,
    );
  const remaining = rules.filter((rule) => !matches(rule));
  if (action.type === "schedule") {
    remaining.push({
      scope,
      topic: action.topic,
      frequency: action.frequency,
      started: today,
      checked: today,
      unread: false,
    });
  }
  return remaining;
}

function bills(ledger: Ledger, today: string): FinanceAnswer {
  const payments = entries(ledger, original(ledger)).filter(
    ({ status, id, transaction: row }) =>
      status === "planned" &&
      !row?.transferId &&
      !row?.transferCandidate &&
      (id === "rent" ||
        id === "renewal" ||
        row?.kind === "bill" ||
        row?.kind === "subscription"),
  );
  const facts: FinanceFact[] = payments.map((row) => {
    const date =
      row.transaction?.date ?? "2027-03-" + String(row.day).padStart(2, "0");
    return {
      label: row.label,
      value: formatAmount(-row.amount, row.currency),
      detail: date + (date < today ? " · Past planned date" : " · Scheduled"),
    };
  });
  const { suggestions } = subscriptions(ledger.transactions, today);
  for (const { last, date } of suggestions)
    facts.push({
      label: last.label,
      value: formatAmount(-last.amount, last.currency),
      detail: date + " · Possible renewal based on the last charge",
    });
  const scheduled =
    payments.length +
    (payments.length === 1 ? " scheduled payment" : " scheduled payments");
  const possible =
    suggestions.length +
    (suggestions.length === 1 ? " possible renewal" : " possible renewals");
  return {
    title: "Bills and subscriptions",
    summary: facts.length
      ? scheduled +
        " and " +
        possible +
        "." +
        (facts.length > 8 ? " Showing the first 8." : "")
      : "No scheduled bills or renewals found.",
    facts: facts.slice(0, 8),
    suggestions: [],
  };
}

// Re-evaluate enabled checks against the ledger, never a streaming or unsaved
// scenario. Coalesce missed days into one unread review per topic.
export function runReviews(
  schedules: ReviewSchedule[],
  book: Store,
  today: string,
  paired = false,
) {
  const workspaces = [
    book.Studio,
    book.Household,
    book.Personal,
    ...(book.otherAccounts ?? []),
  ];
  const ledgers = new Map(
    workspaces.map(({ ledger }) => [reviewScope(ledger, paired), ledger]),
  );
  const reports: { schedule: ReviewSchedule; answer: FinanceAnswer }[] = [];
  let changed = false;
  const rules = schedules.map((schedule) => {
    const ledger = ledgers.get(schedule.scope);
    if (!ledger) return schedule;
    const answer =
      schedule.topic === "subscriptions"
        ? bills(ledger, today)
        : queryFinance(ledger, original(ledger), schedule.topic);
    if (nextReviewDate(schedule) <= today) {
      schedule = { ...schedule, checked: today, unread: true };
      changed = true;
    }
    reports.push({ schedule, answer });
    return schedule;
  });
  return { rules, reports, changed, today };
}

export function loadReviews(): ReviewSchedule[] {
  const raw = privateStorage.getItem(key);
  if (!raw) return [];
  return z.array(scheduleSchema).parse(JSON.parse(raw));
}

// Restrict writes to schedule metadata. A report can contain private amounts,
// labels and dates, and must never be persisted alongside its schedule.
export function saveReviews(rules: ReviewSchedule[]) {
  if (rules.length)
    privateStorage.setItem(
      key,
      JSON.stringify(z.array(scheduleSchema).parse(rules)),
    );
  else privateStorage.removeItem(key);
}

export function clearAgentReviews(scope?: string) {
  if (scope) saveReviews(loadReviews().filter((row) => row.scope !== scope));
  else privateStorage.removeItem(key);
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(reviewsCleared));
}
