import { z } from "zod";
import { formatAmount, isCurrency, parseAmount } from "./currencies";
import { forecast, type Forecast } from "./forecast";
import { spaces, type Ledger } from "./ledger";
import { tryDate, type Scenario } from "./scenarios";
import type { LedgerPatch } from "./tools";
import {
  dateSchema,
  dayNumber,
  isoDay,
  receipt,
  transactionSchema,
  transactionsSchema,
} from "./transactions";

const date = z.union([dateSchema, z.literal("today")]);
const amount = z.string().regex(/^\d{1,18}(?:\.\d{1,4})?$/);
const currency = z.string().refine(isCurrency).optional();
const label = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{Cc}\p{Cf}<>]+$/u);
export const actionSchema = z
  .discriminatedUnion("type", [
    z
      .object({
        type: z.literal("add"),
        kind: transactionSchema.shape.kind,
        label,
        amount,
        currency,
        date,
        status: transactionSchema.shape.status.optional(),
      })
      .strict(),
    z.object({ type: z.literal("reserve"), amount, currency }).strict(),
    z
      .object({
        type: z.literal("purchase"),
        amount,
        currency,
        date: date.optional(),
      })
      .strict(),
    z
      .object({
        type: z.literal("delay"),
        label: label.optional(),
        days: z.number().int().min(1).max(366).optional(),
        date: date.optional(),
      })
      .strict(),
    z.object({ type: z.literal("skip"), label }).strict(),
    z.object({ type: z.literal("restore"), label }).strict(),
  ])
  .refine(
    (a) =>
      a.type !== "delay" || (a.date === undefined) !== (a.days === undefined),
  );
export type FinanceAction = z.infer<typeof actionSchema>;

export const actionPrompt = [
  "Offer at most one proposal. Nothing has happened until approved. Never claim success.",
  'Ledger: {type:"add",kind:"income"|"expense"|"bill"|"invoice"|"subscription",label,amount,currency?,date,status?:"planned"|"settled"} (Personal only) or {type:"reserve",amount,currency?}.',
  'Simulations: {type:"purchase",amount,currency?,date?}, {type:"delay",label?,days:number OR date} for an incoming payment, {type:"skip"|"restore",label} for a planned subscription.',
  'Use explicit values in this message only. Copy the label verbatim. Amount is an unsigned decimal string without grouping. Currency is an ISO code. Date is YYYY-MM-DD or literal "today". Use settled for completed transactions only. Ask for missing or ambiguous details.',
  'Example for "I spent $12 on lunch today": {"tools":[],"action":{"type":"add","kind":"expense","label":"lunch","amount":"12","currency":"USD","date":"today","status":"settled"}}.',
].join(" ");

type Proposal = {
  title: string;
  detail: string;
  summary: string;
  forecast: Forecast;
} & (
  | { ledgerPatch: LedgerPatch; planPatch?: never }
  | { planPatch: Partial<Scenario>; ledgerPatch?: never }
);
export type ActionPreview = Proposal | { error: string };

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const months = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

// Resolve dates from the user's words, never from the model's calendar.
function datesIn(question: string, today: string, sample: boolean) {
  const dates: string[] = [];
  const text = normalize(question).replace(
    /\b(?:today|yesterday|tomorrow)\b|\b\d{4}-\d{2}-\d{2}\b|\b([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?\b/g,
    (match, name?: string, day?: string, year?: string) => {
      if (match === "yesterday" || match === "tomorrow")
        dates.push(isoDay(dayNumber(today) + (match === "tomorrow" ? 1 : -1)));
      else if (!name) dates.push(match === "today" ? today : match);
      else {
        const month = months.findIndex(
          (m) => m === name || m.slice(0, 3) === name,
        );
        if (month < 0) return match;
        dates.push(
          (year ?? (sample ? "2027" : "")) +
            "-" +
            String(month + 1).padStart(2, "0") +
            "-" +
            day!.padStart(2, "0"),
        );
      }
      return " ";
    },
  );
  return { dates, text };
}

const symbols: Record<string, string> = {
  $: "USD",
  "€": "EUR",
  "¥": "JPY",
  "£": "GBP",
  "₹": "INR",
  "₩": "KRW",
  CA$: "CAD",
  A$: "AUD",
  NZ$: "NZD",
  S$: "SGD",
  HK$: "HKD",
  "CN¥": "CNY",
  US$: "USD",
};
const moneyWords: Record<string, string> = {
  dollar: "USD",
  euro: "EUR",
  pound: "GBP",
  yen: "JPY",
  rupee: "INR",
};
// Date parts, portions of another number, percentages and inferred FX conversions
// are never evidence for an amount. Ask again on competing monetary values.
function userAmount(
  text: string,
  code: string,
  defaultCode: string,
  proposed: string,
) {
  const tokens = [...text.matchAll(/\d+(?:[.,]\d+)*/g)];
  if (tokens.length !== 1) return null;
  const raw = tokens[0][0];
  if (
    !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,4})?$/.test(
      raw,
    )
  )
    return null;
  const start = tokens[0].index!;
  const before = text.slice(0, start).trimEnd();
  const after = text.slice(start + raw.length);
  const units = [
    ...text.toUpperCase().matchAll(/(?:CA|US|A|NZ|HK|S|CN)?\p{Sc}/gu),
  ].map((m) => symbols[m[0]]);
  for (const word of [
    before.match(/\b([a-z]+)$/)?.[1],
    after.match(/^\s*([a-z]+)\b/)?.[1],
  ]) {
    if (!word) continue;
    if (isCurrency(word.toUpperCase()) && !["try", "all", "top"].includes(word))
      units.push(word.toUpperCase());
    else if (Object.hasOwn(moneyWords, word.replace(/s$/, "")))
      units.push(moneyWords[word.replace(/s$/, "")]);
  }
  if (units.length ? units.some((unit) => unit !== code) : code !== defaultCode)
    return null;
  if (
    /[-−+.]\s*(?:(?:[a-z]{1,3})?\p{Sc}|[a-z]{3})?$/u.test(before) ||
    /^\s*(?:%|(?:percent|hundred|thousand|million|billion|lakh|crore|cents?|[kmb]|days?|weeks?|months?|years?)\b)|^[\w+-]/i.test(
      after,
    )
  )
    return null;
  const value = parseAmount(raw.replaceAll(",", ""), code);
  return value === parseAmount(proposed, code) ? value : null;
}

export function localDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

/** Compute only. The approval button owns every persistent write. */
export function previewAction(
  ledger: Ledger,
  plan: Scenario,
  input: FinanceAction,
  question: string,
  today = localDay(),
): ActionPreview {
  const parsed = actionSchema.safeParse(input);
  if (!parsed.success)
    return { error: "Please give one change with its exact details." };
  const a = parsed.data;
  const personal = ledger.space === "Personal";
  const q = normalize(question);
  if (
    !q ||
    /\b(?:never|not|don['’]?t|without adding|cancel the request)\b/.test(q)
  )
    return { error: "Please confirm which single change you want to review." };
  if ("label" in a && a.label) {
    const name = normalize(a.label);
    const index = q.indexOf(name);
    if (
      index < 0 ||
      /[\p{L}\p{N}]/u.test(q.charAt(index - 1) + q.charAt(index + name.length))
    )
      return {
        error: "Please include the exact transaction name in your message.",
      };
  }
  const { dates, text } = datesIn(question, today, !personal);
  const requested = "date" in a ? a.date : undefined;
  const date = requested === "today" ? today : requested;
  if (
    dates.length !== (date ? 1 : 0) ||
    (date && (dates[0] !== date || !dateSchema.safeParse(date).success))
  )
    return {
      error: "Please give one exact date, such as 2027-04-19, or say today.",
    };
  if (!personal && date && !date.startsWith("2027-03-"))
    return { error: "Choose a date in March 2027 for this sample." };
  const previewPlan = (
    planPatch: Partial<Scenario>,
    title: string,
    detail: string,
  ): Proposal => ({
    title,
    detail,
    summary: "Applied the approved simulation to this plan.",
    planPatch,
    forecast: forecast(ledger, { ...plan, ...planPatch }),
  });
  const rows = ledger.transactions;
  if (a.type === "skip" || a.type === "restore") {
    const eligible = rows.filter(
      (r) =>
        r.kind === "subscription" &&
        !r.transferId &&
        !r.transferCandidate &&
        r.status === "planned" &&
        normalize(r.label) === normalize(a.label),
    );
    if (!personal || eligible.length !== 1)
      return { error: "Name one unique planned subscription in Personal." };
    const row = eligible[0];
    const skipped = new Set(plan.personal?.skipped);
    if (skipped.has(row.id) === (a.type === "skip"))
      return { error: "That subscription is already in the requested state." };
    if (a.type === "skip") skipped.add(row.id);
    else skipped.delete(row.id);
    return previewPlan(
      { personal: { ...plan.personal, skipped: [...skipped] } },
      a.type === "skip" ? "Skip one renewal" : "Restore one renewal",
      row.label +
        " · " +
        formatAmount(-row.amount, row.currency) +
        " on " +
        row.date +
        ". This won’t change your subscription with the merchant.",
    );
  }
  if (a.type === "delay") {
    const targets = rows.filter(
      (r) =>
        receipt([r]) &&
        (a.label
          ? normalize(r.label) === normalize(a.label)
          : !plan.personal?.paymentId || r.id === plan.personal.paymentId),
    );
    const row = targets[0];
    const payer = spaces[ledger.space].payer;
    if (
      personal
        ? targets.length !== 1
        : a.label && !normalize(payer).includes(normalize(a.label))
    )
      return {
        error:
          "Name one planned incoming payment. Settled rows and transfers can’t be moved.",
      };
    const same = personal && row.id === plan.personal?.paymentId;
    if (personal && !same && (plan.personal?.advance || plan.personal?.payOn))
      return {
        error:
          "Clear the existing payment timing before testing another payment.",
      };
    const from = personal
      ? (same && plan.personal?.payOn) || row.date
      : "2027-03-" + String(plan.invoice).padStart(2, "0");
    const duration = [
      ...text.matchAll(/\b(\d+|one|two|three|four)\s*[- ]?\s*(day|week)s?\b/g),
    ];
    if (
      /\b(?:early|earlier|sooner|before|after|between|within)\b/.test(q) ||
      (date && duration.length)
    )
      return { error: "Give just the later payment date or a single delay." };
    if (a.days !== undefined) {
      const [, n, unit] = duration[0] ?? [];
      const count = Number(n) || ["", "one", "two", "three", "four"].indexOf(n);
      if (
        duration.length !== 1 ||
        /[−+.,-]\s*$/.test(text.slice(0, duration[0].index)) ||
        a.days !== count * (unit === "week" ? 7 : 1)
      )
        return {
          error: "Specify the delay in days or give the new payment date.",
        };
    }
    const to = date ?? isoDay(dayNumber(from) + a.days!);
    if (
      to <= from ||
      !dateSchema.safeParse(to).success ||
      (!personal && !to.startsWith("2027-03-"))
    )
      return {
        error: personal
          ? "Choose a later payment date."
          : "Choose a later day in March 2027.",
      };
    const patch = personal
      ? { personal: { ...plan.personal, paymentId: row.id, payOn: to } }
      : { invoice: Number(to.slice(-2)) };
    return previewPlan(
      patch,
      "Delay incoming payment",
      (personal ? row.label : payer) + " · " + from + " → " + to,
    );
  }
  const base =
    a.type === "purchase" && !personal ? "JPY" : ledger.accountCurrency;
  const code = a.currency ?? base;
  if (a.type !== "add" && code !== base)
    return { error: "Give the amount in " + base + "." };
  const amount = userAmount(text, code, base, a.amount);
  if (amount === null || (amount === 0n && a.type !== "reserve"))
    return {
      error: "Give one exact amount in " + code + ", with no other amounts.",
    };
  const money = (n: bigint) => formatAmount(n, code);
  if (a.type === "purchase") {
    const target =
      date ??
      (personal
        ? plan.personal?.spendOn
        : "2027-03-" + String(plan.purchase).padStart(2, "0"));
    if (!target)
      return {
        error: "When would you buy it? Include the amount and purchase date.",
      };
    const day = Number(target.slice(-2));
    if (!personal && tryDate(plan, "purchase", day).purchase !== day)
      return { error: "Unlock the purchase date before moving it." };
    const patch = personal
      ? { price: amount, personal: { ...plan.personal, spendOn: target } }
      : { price: amount, purchase: day };
    return previewPlan(
      patch,
      "Test purchase budget",
      money(amount) +
        " on " +
        target +
        (plan.price
          ? " · replaces the " + money(plan.price) + " purchase in this plan."
          : ""),
    );
  }
  if (/\b(?:what if|imagine|simulate|hypothetical|pretend|suppose)\b/.test(q))
    return {
      error:
        "This would change the ledger. Ask explicitly to record the change.",
    };
  if (a.type === "reserve") {
    if (
      !/\b(?:set|change|raise|increase|lower|reduce|update|make|keep|maintain)\b/.test(
        q,
      ) ||
      !/\b(?:reserve|floor|buffer|cushion|minimum)\b/.test(q) ||
      /\b(?:by|more|less|extra|another)\b/.test(q)
    )
      return { error: "Say which reserve amount to set." };
    if (ledger.reserve === amount)
      return { error: "That is already the current reserve." };
    return {
      title: "Change reserve",
      detail: money(ledger.reserve) + " → " + money(amount),
      summary: "Updated the approved reserve.",
      ledgerPatch: { reserve: amount },
      forecast: forecast({ ...ledger, reserve: amount }, plan),
    };
  }
  if (!personal)
    return { error: "Switch to Personal to record a transaction." };
  if (
    !date ||
    !/\b(?:add|log|record|enter|schedule|book|paid|spent|received|earned|bought)\b/.test(
      q,
    ) ||
    /\b(?:transfer|refund)\b/.test(q)
  )
    return {
      error:
        "Name one transaction to add with its amount and date. Use Accounts for transfers.",
    };
  const incoming = a.kind === "income" || a.kind === "invoice";
  if (
    (incoming && /\b(?:expense|spent|bought)\b/.test(q)) ||
    (!incoming && /\b(?:income|earned|received)\b/.test(q))
  )
    return { error: "Confirm whether this is money coming in or going out." };
  const completed =
    /\b(?:settled|paid|spent|received|earned|bought|cleared|posted)\b/.test(q);
  const status =
    a.status ?? (completed && date <= today ? "settled" : "planned");
  if (
    status === "settled" &&
    (!completed ||
      date > today ||
      /\b(?:planned|pending|will|expect|scheduled)\b/.test(q))
  )
    return {
      error:
        "Specify whether this payment has already settled and on which date.",
    };
  if (status === "settled" && ledger.statements?.some((s) => s.date >= date))
    return {
      error:
        "Review this settled entry in Transactions because it may reopen a statement.",
    };
  const signed = incoming ? amount : -amount;
  if (
    rows.some(
      (r) =>
        r.date === date &&
        r.currency === code &&
        r.amount === signed &&
        normalize(r.label) === normalize(a.label),
    )
  )
    return {
      error:
        "A matching transaction already exists. Check Transactions before adding another.",
    };
  const transactions = [
    ...rows,
    {
      id: "pending-proposal",
      label: a.label,
      kind: a.kind,
      amount: signed,
      currency: code,
      date,
      status,
      source: "Conversation",
    },
  ];
  if (!transactionsSchema.safeParse(transactions).success)
    return { error: "Check the transaction details and the 500-row limit." };
  return {
    title: "Add " + a.kind,
    detail: a.label + " · " + money(signed) + " · " + date + " · " + status,
    summary: "Added the approved " + a.kind + ".",
    ledgerPatch: { transactions },
    forecast: forecast({ ...ledger, transactions }, plan),
  };
}
