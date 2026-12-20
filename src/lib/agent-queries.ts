import { solveAdvance } from "./advance";
import { dayKey } from "./cash-calendar";
import { formatAmount } from "./currencies";
import { forecast, lowFromDebit, type Posting } from "./forecast";
import { spaces, type Entry, type Ledger } from "./ledger";
import { settle } from "./money";
import { schedule } from "./planning";
import { subscriptions } from "./recurring";
import { advanceDay, entries, original, type Scenario } from "./scenarios";
import { offerLimit, sampleDebitLimit, solve } from "./solver";
import { merchantKey } from "./spending";
import type { Store } from "./tools";
import {
  dateLabel,
  dayNumber,
  firstDate,
  isoDay,
  settledValue,
  type Transaction,
} from "./transactions";

const titles = {
  overview: "Financial overview",
  cashflow: "Cash flow",
  spending: "Spending",
  income: "Income",
  subscriptions: "Subscriptions",
  budget: "Purchase budget",
  audit: "Transaction check",
  accounts: "Account balances",
  payments: "Payment schedule",
  goals: "Savings and reserve",
};
export type FinanceTool = keyof typeof titles;
// Local navigation only. Targets never leave the device: shared excerpts,
// automatic totals and model history use labels, values and details alone.
export type FactTarget =
  { kind: "day"; day: number } | { kind: "transaction"; id: string };
export type FinanceFact = {
  label: string;
  value: string;
  detail?: string;
  target?: FactTarget;
};
export type FinanceAnswer = {
  title: string;
  summary: string;
  facts: FinanceFact[];
  suggestions: string[];
};

// Follow-ups can become outbound questions. Keep ledger-derived text in facts
// and summaries only, even when the user clicks a suggested question.
export const questions = {
  overview: "How does my plan look overall?",
  cashflow: "When does my balance get lowest?",
  spending: "Where is my money going?",
  income: "Which payments make up my income?",
  subscriptions: "Which subscriptions are coming up?",
  budget: "How much can I spend while keeping my reserve?",
  audit: "Are there duplicates, spikes or missing rates?",
  accounts: "How do my account balances compare?",
  payments: "Which payments are due and could an advance help?",
  goals: "Will I meet my savings goal and keep my reserve?",
} satisfies Record<FinanceTool, string>;

function clean(text: string) {
  return (
    text
      .replace(/[\u202a-\u202e\u2066-\u2069]/gu, "")
      .replace(/\s+/gu, " ")
      .trim() || "Unnamed"
  );
}

const march = dayNumber("2027-03-01");
function dateOf(row: Entry) {
  return isoDay(row.account === "Personal" ? row.day : march + row.day - 1);
}
function transfer(row: Entry) {
  return row.transaction?.transferId || row.transaction?.transferCandidate;
}
const sum = (rows: Posting[]) =>
  rows.reduce((total, row) => total + row.delta, 0n);

// A recorded Personal row opens in the editor. Scenario rows, planning
// projections and sample entries open the calculation for their day.
function targetOf(ledger: Ledger, row: Entry): FactTarget {
  const id = row.transaction?.id;
  return id && ledger.transactions.some((tx) => tx.id === id)
    ? { kind: "transaction", id }
    : { kind: "day", day: row.day };
}

function rateFact(row: Entry, ledger: Ledger): FinanceFact {
  return {
    label: clean(row.label),
    value: row.currency + " → " + ledger.accountCurrency,
    detail: dateOf(row) + " · Rate needed · " + clean(row.source),
    target: targetOf(ledger, row),
  };
}

// A forecast stops at the first missing quote. For a historical question,
// recover the priced prefix only. Never count an unpriced entry as zero.
function projection(ledger: Ledger, plan: Scenario, month?: string) {
  const f = forecast(ledger, plan);
  let series: Posting[];
  if (!f.blocked) series = f.series;
  else {
    if (!month || dateOf(f.blocked).slice(0, 7) <= month)
      return { blocked: f.blocked };
    series = [];
    let balance = 0n;
    for (const row of entries(ledger, plan)) {
      if (dateOf(row).slice(0, 7) > month) break;
      const delta = row.transaction
        ? settledValue(row.transaction, ledger.accountCurrency)
        : ledger.space === "Personal"
          ? row.amount
          : settle(row.amount, row.currency, ledger.rates);
      if (delta === null) return { blocked: row };
      balance += delta;
      series.push({ ...row, delta, balance });
    }
  }
  const rows = series.filter(
    (row) => row.id !== "opening" && (!month || dateOf(row).startsWith(month)),
  );
  const first = rows[0];
  if (!first) return { empty: true };
  const opening = first.balance - first.delta;
  const openingDate = dateOf(series[0]);
  const start =
    month && openingDate < month + "-01" ? month + "-01" : openingDate;
  const low = rows.reduce<Posting | null>(
    (min, row) => (row.balance < (min?.balance ?? opening) ? row : min),
    null,
  );
  const breach = rows.find((row) => row.balance < ledger.reserve);
  const closing = rows.at(-1)!.balance;
  const lowest = low?.balance ?? opening;
  // An opening low is the balance at the start of the period. Its day lists
  // that opening line before the day's own postings.
  const startDay =
    dayNumber(start) - (ledger.space === "Personal" ? 0 : march - 1);
  return {
    rows,
    opening,
    closing,
    lowest,
    lowDay: low?.day ?? startDay,
    lowDate: low ? dateOf(low) : start,
    lowLabel: low ? clean(low.label) : "Opening balance",
    breachedOn: opening < ledger.reserve ? start : breach && dateOf(breach),
  };
}

function audit(ledger: Ledger, plan: Scenario, month?: string) {
  const facts: FinanceFact[] = [];
  const seen = new Set<string>();
  const previous = new Map<string, Transaction>();
  // Inspect real records, including renewals hidden by a scenario. Never
  // classify two proposed legs of a single invoice as duplicate imports.
  const rows = ledger.space === "Personal" ? ledger.transactions : [];
  let count = 0;
  if (ledger.space !== "Personal") {
    for (const row of entries(ledger, plan)) {
      if (row.id === "opening" || (month && !dateOf(row).startsWith(month)))
        continue;
      count++;
      if (settle(row.amount, row.currency, ledger.rates) === null)
        facts.push(rateFact(row, ledger));
    }
  }
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = JSON.stringify([merchantKey(row.label), row.currency]);
    const prior = previous.get(key);
    const debit = row.amount < 0n && !row.transferId && !row.transferCandidate;
    if (debit) previous.set(key, row);
    if (month && !row.date.startsWith(month)) continue;
    count++;
    const detail = row.date + " · " + clean(row.source);
    const flag = (issue: string, extra?: string) =>
      facts.push({
        label: issue + " · " + clean(row.label),
        value: formatAmount(row.amount, row.currency),
        detail: detail + (extra ? " · " + extra : ""),
        target: { kind: "transaction", id: row.id },
      });
    if (settledValue(row, ledger.accountCurrency) === null)
      flag("Rate needed", row.currency + " → " + ledger.accountCurrency);
    if (row.transferCandidate && !row.transferId) flag("Unmatched transfer");
    if (row.transferId || row.transferCandidate) continue;
    const signature = [key, row.date, row.amount].join("|");
    if (seen.has(signature)) flag("Possible duplicate");
    else if (
      debit &&
      prior &&
      prior.date < row.date &&
      -row.amount * 2n >= -prior.amount * 3n
    )
      flag(
        "Spending spike",
        "Previous charge " +
          formatAmount(-prior.amount, row.currency) +
          " on " +
          prior.date,
      );
    seen.add(signature);
  }
  return { count, facts };
}

// Use the last recorded settlement as the observation date. A possible repeat
// can fall in a month with no recorded postings and must not change cash flow.
function possibleRenewals(ledger: Ledger, month?: string): FinanceFact[] {
  const lastPaid = ledger.transactions
    .filter((row) => row.status === "settled")
    .map((row) => row.date)
    .sort()
    .at(-1);
  if (!lastPaid) return [];
  return subscriptions(ledger.transactions, lastPaid)
    .suggestions.filter(
      (s) => s.previous && (!month || s.date.startsWith(month)),
    )
    .map(({ last, date }) => ({
      label: clean(last.label),
      value: formatAmount(-last.amount, last.currency),
      detail:
        "Possible renewal on " +
        date +
        " · Last paid " +
        last.date +
        " · Excluded from totals",
      target: { kind: "transaction", id: last.id },
    }));
}

function paymentFacts(
  ledger: Ledger,
  plan: Scenario,
  month?: string,
): FinanceFact[] {
  if (ledger.space === "Personal") {
    const split = solveAdvance(ledger, plan);
    if (!split || (month && !split.due.startsWith(month))) return [];
    const { transaction, amount, date, remainder, due, limit, atLimit } = split;
    if (limit !== null && atLimit && !atLimit.blocked)
      return [
        {
          label: "Client limit",
          value: formatAmount(limit, transaction.currency),
          detail:
            date +
            " · " +
            clean(transaction.label) +
            " · " +
            formatAmount(atLimit.gap, ledger.accountCurrency) +
            " short of reserve",
        },
      ];
    const target = { kind: "transaction", id: transaction.id } as const;
    return [
      {
        label: "Minimum advance",
        value: formatAmount(amount, transaction.currency),
        detail: "By " + date + " · " + clean(transaction.label),
        target,
      },
      {
        label: "Remainder",
        value: formatAmount(remainder, transaction.currency),
        detail: due,
        target,
      },
    ];
  }
  const split = solve(ledger, plan);
  if (split.reason === "cap" && plan.cap !== null)
    return [
      {
        label: "Client limit",
        value: formatAmount(plan.cap, "EUR"),
        detail: "The advance cannot cover the reserve gap.",
      },
    ];
  if (split.reason !== "split") return [];
  return [
    {
      label: "Minimum advance",
      value: formatAmount(split.early, "EUR"),
      detail:
        "By " +
        isoDay(march + advanceDay - 1) +
        " · " +
        spaces[ledger.space].payer,
      target: { kind: "day", day: advanceDay },
    },
    {
      label: "Remainder",
      value: formatAmount(split.remainder, "EUR"),
      detail: isoDay(march + plan.invoice - 1),
      target: { kind: "day", day: plan.invoice },
    },
  ];
}

function accountFacts(
  ledger: Ledger,
  plan: Scenario,
  month?: string,
  book?: Store,
): FinanceFact[] {
  const others =
    ledger.space === "Personal" && book
      ? [book.Personal, ...(book.otherAccounts ?? [])]
          .map((w) => w.ledger)
          .filter(
            (l) =>
              (l.accountId ?? "primary") !== (ledger.accountId ?? "primary"),
          )
      : [];
  return [ledger, ...others].map((l, i) => {
    const label =
      l.space === "Personal" ? clean(l.accountName ?? "Main account") : l.space;
    const currency = l.accountCurrency;
    const result = projection(l, i ? original(l) : plan, month);
    if (result.blocked)
      return {
        label,
        value: "Rate needed",
        detail:
          clean(result.blocked.label) +
          " · " +
          dateOf(result.blocked) +
          " · " +
          currency,
      };
    if (!result.rows)
      return {
        label,
        value: month ? "No entries" : formatAmount(l.opening, currency),
        detail: currency + (month ? "" : " · Opening only"),
      };
    // Only the open account's days can be shown.
    return {
      label,
      value: formatAmount(result.closing, currency),
      detail:
        currency +
        (i ? " · Original plan" : " · Current plan") +
        " · Low " +
        formatAmount(result.lowest, currency) +
        " on " +
        result.lowDate +
        (result.breachedOn ? " · Below reserve" : ""),
      ...(!i && { target: { kind: "day", day: result.lowDay } as const }),
    };
  });
}

// Personal quotes are tied to individual transactions, never a new debit.
function sampleSpendingLimit(ledger: Ledger, limit: bigint, unit: string) {
  if (
    ledger.space === "Personal" ||
    ledger.accountCurrency !== "USD" ||
    (unit !== "EUR" && unit !== "JPY")
  )
    return;
  const max = sampleDebitLimit(limit, unit, ledger.rates);
  if (max === null) return;
  const amount = limit > 0n ? max : 0n;
  return {
    amount: formatAmount(amount, unit),
    debit: formatAmount(settle(amount, unit, ledger.rates)!, "USD"),
    quote:
      unit === "EUR"
        ? "1 EUR = " + ledger.rates.eur + " USD"
        : "1 USD = " + ledger.rates.jpy + " JPY",
  };
}

// Additional spending keeps the planned purchase and every other commitment.
// The limiting balance may be on the requested day or in a later month.
export function extraSpending(
  ledger: Ledger,
  plan: Scenario,
  date: string,
  requested = ledger.accountCurrency,
): FinanceAnswer {
  const day = dayKey(date, ledger.space === "Personal");
  const currency = ledger.accountCurrency;
  const title = "Extra spending · " + currency;
  if (day === null)
    return {
      title,
      summary: "Choose a date in March 2027 for this sample.",
      facts: [],
      suggestions: [],
    };
  const f = forecast(ledger, plan);
  if (f.blocked)
    return {
      title,
      summary:
        "A rate is missing. I can't calculate extra spending until the forecast is complete.",
      facts: [rateFact(f.blocked, ledger)],
      suggestions: [questions.audit],
    };
  const low = lowFromDebit(f.series, day);
  const margin = low.balance - ledger.reserve;
  const limit = margin > 0n ? margin : 0n;
  const money = (value: bigint) => formatAmount(value, currency);
  const lowDate = low.day < day ? date : dateOf(low);
  const when = dateLabel(dayNumber(date), true);
  const foreign = requested !== currency;
  const converted = foreign
    ? sampleSpendingLimit(ledger, limit, requested)
    : undefined;
  const amount = converted?.amount ?? money(limit);
  const missing = foreign && !converted;
  const reason =
    margin < 0n
      ? "Your projected balance" +
        (lowDate === date ? "" : " on " + dateLabel(dayNumber(lowDate))) +
        " is " +
        money(low.balance) +
        ", " +
        money(-margin) +
        " below your " +
        money(ledger.reserve) +
        " reserve."
      : "That leaves at least " +
        money(ledger.reserve) +
        " from then on." +
        (f.breach ? " An earlier shortfall remains." : "");
  return {
    title: converted ? "Extra spending · " + requested : title,
    summary:
      (missing
        ? "I need a " +
          requested +
          " → " +
          currency +
          " rate to convert this limit. "
        : "") +
      amount +
      " extra on " +
      when +
      ". " +
      reason,
    facts: [
      {
        label: missing ? "Limit in account currency" : "Extra spending limit",
        value: amount,
        detail: date,
        target: { kind: "day", day },
      },
      ...(converted
        ? [
            {
              label: "Account debit",
              value: converted.debit,
              detail: converted.quote,
            },
          ]
        : []),
      {
        label: "Lowest planned balance",
        value: money(low.balance),
        detail:
          lowDate +
          " · " +
          (low.day < day ? "Balance carried forward" : clean(low.label)),
        target: { kind: "day", day: Math.max(day, low.day) },
      },
      { label: "Reserve", value: money(ledger.reserve) },
    ],
    suggestions: [questions.cashflow, questions.payments],
  };
}

export function queryFinance(
  ledger: Ledger,
  plan: Scenario,
  tool: FinanceTool,
  month?: string,
  book?: Store,
): FinanceAnswer {
  const currency = ledger.accountCurrency;
  const money = (amount: bigint) => formatAmount(amount, currency);
  const answer = (
    summary: string,
    facts: FinanceFact[],
    ...next: FinanceTool[]
  ): FinanceAnswer => ({
    title: [titles[tool], month, tool === "accounts" ? "" : currency]
      .filter(Boolean)
      .join(" · "),
    summary:
      summary + (facts.length > 8 ? " Showing 8 of " + facts.length + "." : ""),
    facts: facts.slice(0, 8),
    suggestions: next
      .filter((key) => key !== tool)
      .map((key) => questions[key]),
  });
  if (month !== undefined && !/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(month))
    return {
      title: titles[tool],
      summary: "Choose a month in YYYY-MM format.",
      facts: [],
      suggestions: [],
    };
  if (tool === "accounts")
    return answer(
      "Projected closing balances in each account’s own currency.",
      accountFacts(ledger, plan, month, book),
      "cashflow",
      "audit",
    );
  if (tool === "audit") {
    const { count, facts } = audit(ledger, plan, month);
    return answer(
      !count
        ? "There are no transactions to check."
        : facts.length
          ? "I found " +
            facts.length +
            (facts.length === 1 ? " item" : " items") +
            " to review across " +
            count +
            " entries."
          : "No missing rates, possible duplicates, unmatched transfers or spending spikes found.",
      facts,
      "spending",
      "cashflow",
    );
  }
  const data = projection(ledger, plan, month);
  if (data.blocked)
    return answer(
      "I need a rate for " +
        clean(data.blocked.label) +
        " before I can calculate this plan.",
      [rateFact(data.blocked, ledger)],
      "audit",
      "accounts",
    );
  const estimates =
    tool === "subscriptions" ? possibleRenewals(ledger, month) : [];
  if (!data.rows && estimates.length)
    return answer(
      "No renewals are scheduled. These possible repeats are based on recorded charges.",
      estimates,
      "spending",
      "cashflow",
    );
  if (!data.rows)
    return answer(
      month
        ? "There are no entries in this plan for " + month + "."
        : "Add transactions or import a statement to build a forecast.",
      month
        ? []
        : [
            { label: "Opening balance", value: money(ledger.opening) },
            { label: "Reserve", value: money(ledger.reserve) },
          ],
      "accounts",
      "overview",
    );
  const {
    rows,
    opening,
    closing,
    lowest,
    lowDay,
    lowDate,
    lowLabel,
    breachedOn,
  } = data;
  const end = dateOf(rows.at(-1)!);
  const low: FinanceFact = {
    label: "Lowest balance",
    value: money(lowest),
    detail: lowDate + " · " + lowLabel,
    target: { kind: "day", day: lowDay },
  };
  const reserve = { label: "Reserve", value: money(ledger.reserve) };
  const close: FinanceFact = {
    label: "Projected closing balance",
    value: money(closing),
    detail: "After " + end,
    target: { kind: "day", day: rows.at(-1)!.day },
  };
  const result = breachedOn
    ? "The balance first falls below reserve on " +
      breachedOn +
      ". The largest gap is " +
      money(ledger.reserve - lowest) +
      "."
    : "The reserve holds with " +
      money(lowest - ledger.reserve) +
      " to spare at the low point.";
  const external = rows.filter((row) => !transfer(row));
  const income = external.filter((row) => row.amount > 0n);
  const charges = external.filter((row) => row.amount < 0n);
  const transfers = rows.filter(transfer);
  const detail = (row: Posting) =>
    [
      dateOf(row),
      row.status,
      row.currency !== currency && formatAmount(row.amount, row.currency),
      clean(row.source),
    ]
      .filter(Boolean)
      .join(" · ");
  const fact = (row: Posting): FinanceFact => ({
    label: clean(row.label),
    value: money(row.delta),
    detail: detail(row),
    target: targetOf(ledger, row),
  });
  switch (tool) {
    case "overview": {
      const pending = external.filter(
        (row) => row.status !== "settled" && row.amount !== 0n,
      );
      const receipt = pending.find((row) => row.amount > 0n);
      const debit = pending.find((row) => row.amount < 0n);
      return answer(
        result,
        [
          close,
          low,
          reserve,
          { label: "Income", value: money(sum(income)) },
          { label: "Spending", value: money(-sum(charges)) },
          ...(receipt ? [fact(receipt)] : []),
          ...(debit ? [fact(debit)] : []),
        ],
        "cashflow",
        breachedOn ? "payments" : "budget",
        "spending",
      );
    }
    case "cashflow": {
      const facts = [
        { label: "Opening balance", value: money(opening) },
        { label: "Income", value: money(sum(income)) },
        { label: "Spending", value: money(-sum(charges)) },
        ...(transfers.length
          ? [{ label: "Net transfers", value: money(sum(transfers)) }]
          : []),
        { label: "Net change", value: money(closing - opening) },
        close,
        low,
        reserve,
      ];
      return answer(
        result,
        facts,
        breachedOn ? "payments" : "budget",
        "spending",
        "goals",
      );
    }
    case "spending":
    case "income": {
      const out = tool === "spending";
      const selected = out ? charges : income;
      if (!selected.length)
        return answer(
          out ? "No expenses in this period." : "No income in this period.",
          [],
          "cashflow",
          "payments",
        );
      const amount = (items: Posting[]) => money((out ? -1n : 1n) * sum(items));
      const settled = selected.filter((row) => row.status === "settled");
      const planned = selected.filter((row) => row.status !== "settled");
      const rules = new Map(
        ledger.categoryRules?.map((rule) => [
          merchantKey(rule.merchant),
          clean(rule.category),
        ]),
      );
      const sorted = [...selected].sort((a, b) => {
        const difference = out ? a.delta - b.delta : b.delta - a.delta;
        return difference > 0n ? 1 : difference < 0n ? -1 : 0;
      });
      return answer(
        (out ? "Expenses total " : "Income totals ") +
          amount(selected) +
          " including " +
          amount(settled) +
          " settled and " +
          amount(planned) +
          " planned or conditional.",
        sorted.map((row) => {
          const category = out && rules.get(merchantKey(row.label));
          return category
            ? { ...fact(row), detail: category + " · " + detail(row) }
            : fact(row);
        }),
        "cashflow",
        out ? "subscriptions" : "payments",
        "audit",
      );
    }
    case "payments": {
      const pending = external.filter(
        (row) => row.status !== "settled" && row.amount !== 0n,
      );
      const split = paymentFacts(ledger, plan, month);
      return answer(
        split.length
          ? "The advance check comes first. The current payment schedule follows."
          : pending.length
            ? "Scheduled and conditional payments are listed in posting order."
            : "No pending payments in this period.",
        [...split, ...pending.map(fact)],
        "cashflow",
        "budget",
      );
    }
    case "subscriptions": {
      const renewals = charges.filter(
        (row) =>
          row.id === "renewal" || row.transaction?.kind === "subscription",
      );
      const planned = renewals.filter((row) => row.status !== "settled");
      const facts = [
        ...planned.map(fact),
        ...estimates,
        ...renewals
          .filter((row) => row.status === "settled")
          .reverse()
          .map(fact),
      ];
      return answer(
        facts.length
          ? money(-sum(planned)) +
              " in scheduled renewals." +
              (estimates.length
                ? " Possible repeats are estimates based on recorded charges."
                : "")
          : "No scheduled or recurring subscription charges found in this plan.",
        facts,
        "spending",
        "goals",
      );
    }
    case "budget": {
      const purchase = rows.find((row) => row.id === "purchase");
      const date = purchase
        ? dateOf(purchase)
        : (plan.personal?.spendOn ?? firstDate(ledger.transactions));
      if (month && !date.startsWith(month))
        return answer(
          "The purchase falls outside this month.",
          [low, reserve],
          "cashflow",
          "overview",
        );
      const ceiling = offerLimit(ledger, plan);
      if (ceiling.kind === "blocked")
        return answer(
          "The purchase needs a rate before I can calculate its limit.",
          [rateFact(ceiling.blocked, ledger)],
          "audit",
        );
      if (ceiling.kind === "invalid")
        return answer(
          "Check the payment dates and advance limit before testing a purchase.",
          [],
          "payments",
        );
      if (ceiling.kind === "impossible")
        return answer(
          "Even with no purchase, the full plan falls below reserve.",
          [
            {
              label: "Shortfall without purchase",
              value: money(ceiling.result.gap),
              detail:
                dateOf(ceiling.result.lowest) +
                " · " +
                clean(ceiling.result.lowest.label),
              target: { kind: "day", day: ceiling.result.lowest.day },
            },
            reserve,
          ],
          "payments",
          "spending",
        );
      const code = ledger.space === "Personal" ? currency : "JPY";
      return answer(
        "The most you can spend on " +
          date +
          " while keeping the reserve across the full plan is " +
          formatAmount(ceiling.price, code) +
          ".",
        [
          {
            label: "Low at the limit",
            value: money(ceiling.result.lowest.balance),
            detail: dateOf(ceiling.result.lowest),
            target: { kind: "day", day: ceiling.result.lowest.day },
          },
          {
            label: "At " + formatAmount(ceiling.price + 1n, code),
            value: money(ceiling.more.lowest.balance),
            detail: dateOf(ceiling.more.lowest) + " · Below reserve",
            target: { kind: "day", day: ceiling.more.lowest.day },
          },
          reserve,
        ],
        "payments",
        "cashflow",
      );
    }
    case "goals": {
      const planning = plan.personal?.planning;
      const facts: FinanceFact[] = [reserve, low];
      if (planning?.savings) {
        const deposits = schedule(planning, "savings").filter(
          (item) => !month || item.date.startsWith(month),
        );
        facts.unshift(
          {
            label: "Savings target",
            value: money(planning.savings.amount),
            detail: "By " + planning.savings.end,
          },
          {
            label: "Planned contributions",
            value: money(deposits.reduce((n, d) => n + d.payment, 0n)),
            detail: deposits[0] && "First deposit " + deposits[0].date,
          },
        );
      }
      return answer(
        (planning?.savings
          ? "Contributions are projections. "
          : "No separate savings target is set. ") + result,
        facts,
        "budget",
        "subscriptions",
      );
    }
  }
}
