import { localDay, previewAction, type FinanceAction } from "./agent-actions";
import type { AgentPlan } from "./agent-protocol";
import type { FinanceTool } from "./agent-queries";
import { amountText, formatAmount, minorDigits } from "./currencies";
import { forecast } from "./forecast";
import { spaces, type Ledger } from "./ledger";
import type { Scenario } from "./scenarios";
import {
  dateLabel,
  dayNumber,
  firstDate,
  isoDay,
  receipt,
} from "./transactions";

export type AnswerChart = NonNullable<AgentPlan["chart"]>;

// Every investigative answer gets a picture. The model may choose one; the
// app picks the rest locally. All charts show the full plan.
const toolCharts: Record<FinanceTool, AnswerChart> = {
  overview: { dataset: "balances", kind: "area" },
  cashflow: { dataset: "balances", kind: "area" },
  spending: { dataset: "categories", kind: "donut" },
  income: { dataset: "cashflow", kind: "bar" },
  subscriptions: { dataset: "renewals", kind: "bar" },
  budget: { dataset: "balances", kind: "area" },
  audit: { dataset: "transactions", kind: "table" },
  accounts: { dataset: "accounts", kind: "comparison" },
  payments: { dataset: "balances", kind: "area" },
  goals: { dataset: "balances", kind: "area" },
};

// A chart needs at least two points or parts to say more than its card. A
// table only needs one row.
const enough = (chart: AnswerChart, rows: number) =>
  rows >= (chart.kind === "table" ? 1 : 2);

/** Charts for an answer: the model's choice first, then one per tool.
 * `rows` counts what each dataset would draw now. An empty or single-item
 * chart is left out, and the balance line stands in when none is left. */
export function answerCharts(
  plan: AgentPlan,
  ledger: Ledger,
  rows?: (dataset: AnswerChart["dataset"]) => number,
  limit = 2,
) {
  if (!plan.tools.length && !plan.chart) return [];
  // Without category rules every Personal expense is uncategorized, so a
  // merchant split says more about where the money goes.
  const local = plan.tools.map((tool) =>
    tool === "spending" &&
    ledger.space === "Personal" &&
    !ledger.categoryRules?.length
      ? ({ dataset: "merchants", kind: "donut" } as const)
      : toolCharts[tool],
  );
  const seen = new Set<string>();
  const useful = (chart?: AnswerChart): chart is AnswerChart =>
    !!chart && (!rows || enough(chart, rows(chart.dataset)));
  const charts = [plan.chart, ...local].filter(
    (chart): chart is AnswerChart => {
      if (!chart || seen.has(chart.dataset)) return false;
      seen.add(chart.dataset);
      return useful(chart);
    },
  );
  const fallback = toolCharts.cashflow;
  return (charts.length || !useful(fallback) ? charts : [fallback]).slice(
    0,
    limit,
  );
}

export type NextStep = {
  id: "later-purchase" | "lower-reserve" | "skip-renewal" | "late-payment";
  label: string;
  action: FinanceAction;
  // Local wording that the approval checks read. It never reaches a model.
  question: string;
  // A stress test only previews its result. It can't change this plan.
  test?: true;
};

const fixes = new Set<FinanceTool>([
  "overview",
  "cashflow",
  "spending",
  "budget",
  "payments",
  "goals",
  "accounts",
]);
const renewals = new Set<FinanceTool>(["subscriptions", "spending"]);
// Only a question about incoming money gets a late-payment test.
const timing = new Set<FinanceTool>(["income", "payments"]);

/** Up to two proposals that follow from an answer. Each is checked with the
 * same rules as a model proposal and still needs approval to change anything. */
export function nextSteps(
  ledger: Ledger,
  plan: Scenario,
  tools: readonly FinanceTool[],
  today = localDay(),
): NextStep[] {
  const f = forecast(ledger, plan);
  if (f.blocked || !tools.length) return [];
  const personal = ledger.space === "Personal";
  const code = ledger.accountCurrency;
  const sampleDay = (day: number) => "2027-03-" + String(day).padStart(2, "0");
  const when = (date: string) =>
    personal ? dateLabel(dayNumber(date)) : "Mar " + Number(date.slice(-2));
  const steps: NextStep[] = [];
  const check = (step: NextStep, safe = false) => {
    const preview = previewAction(
      ledger,
      plan,
      step.action,
      step.question,
      today,
    );
    if ("error" in preview || preview.forecast.blocked) return false;
    return !safe || !preview.forecast.breach;
  };
  const any = (set: Set<FinanceTool>) => tools.some((tool) => set.has(tool));

  if (f.breach && any(fixes)) {
    // The earliest later purchase date that keeps the reserve, if any.
    if (plan.price > 0n) {
      const price = amountText(plan.price, personal ? code : "JPY");
      const start = personal
        ? dayNumber(plan.personal?.spendOn ?? firstDate(ledger.transactions))
        : plan.purchase;
      const end = personal
        ? Math.min(start + 120, f.series.at(-1)!.day + 1)
        : 31;
      for (let day = start + 1; day <= end; day++) {
        const date = personal ? isoDay(day) : sampleDay(day);
        const step: NextStep = {
          id: "later-purchase",
          label: "Buy on " + when(date) + " instead",
          action: { type: "purchase", amount: price, date },
          question: "Test the purchase of " + price + " on " + date,
        };
        if (check(step, true)) {
          steps.push(step);
          break;
        }
      }
    }
    // A lower reserve only helps while the projected low stays positive.
    const scale = 10n ** BigInt(minorDigits(code));
    const floor = (f.lowest.balance / scale) * scale;
    if (f.lowest.balance > 0n && floor > 0n && floor < ledger.reserve) {
      const step: NextStep = {
        id: "lower-reserve",
        label: "Lower reserve to " + formatAmount(floor, code),
        action: { type: "reserve", amount: amountText(floor, code) },
        question: "Set my reserve to " + amountText(floor, code),
      };
      if (check(step)) steps.push(step);
    }
  }

  if (personal && any(renewals)) {
    const skipped = new Set(plan.personal?.skipped);
    const upcoming = ledger.transactions
      .filter(
        (row) =>
          row.kind === "subscription" &&
          row.status === "planned" &&
          !row.transferId &&
          !row.transferCandidate &&
          !skipped.has(row.id),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const row of upcoming) {
      const label = row.label.trim().replace(/\s+/g, " ");
      if (!label || label.length > 80 || /[\p{Cc}\p{Cf}<>]/u.test(label))
        continue;
      const step: NextStep = {
        id: "skip-renewal",
        label:
          "Skip " +
          label +
          (/renewal|subscription/i.test(label) ? "" : " renewal") +
          " · " +
          when(row.date),
        action: { type: "skip", label },
        question: "Skip " + label,
      };
      if (check(step)) {
        steps.push(step);
        break;
      }
    }
  }

  if (!f.breach && any(timing)) {
    // A stress test: the same plan if the next expected payment is up to two
    // weeks late. It previews the result and never changes this plan.
    // Samples stay within March.
    const row = personal
      ? receipt(ledger.transactions, plan.personal?.paymentId)
      : undefined;
    const label = row?.label.trim().replace(/\s+/g, " ");
    const name = personal ? label : spaces[ledger.space].payer;
    const from = personal
      ? row &&
        ((plan.personal?.paymentId === row.id && plan.personal.payOn) ||
          row.date)
      : sampleDay(plan.invoice);
    if (from && (!personal || label)) {
      const to = personal
        ? isoDay(dayNumber(from) + 14)
        : sampleDay(Math.min(plan.invoice + 14, 31));
      const step: NextStep = {
        id: "late-payment",
        label: "If " + name + " lands " + when(to),
        test: true,
        action: personal
          ? { type: "delay", label, date: to }
          : { type: "delay", date: to },
        question: personal
          ? "Move " + label + " to " + to
          : "Move the client payment to " + to,
      };
      if (to > from && check(step)) steps.push(step);
    }
  }
  return steps.slice(0, 2);
}
