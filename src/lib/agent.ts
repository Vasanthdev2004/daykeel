import { z } from "zod";
import { chatPrefix as prefix, privateStorage } from "./vault-storage";
import {
  agentInput,
  agentLimit,
  agentPlan,
  parseAgentReply,
  type AgentInput,
  type AgentPlan,
} from "./agent-protocol";
import { localDay } from "./agent-actions";
import {
  extraSpending,
  queryFinance,
  type FinanceAnswer,
} from "./agent-queries";
import type { Store } from "./tools";
import type { Ledger } from "./ledger";
import type { Scenario } from "./scenarios";
import type { Selection } from "./providers";
import { formatAmount, isCurrency } from "./currencies";
import { extraSpendingCurrency } from "./instructions";
import { dateSchema, settledValue } from "./transactions";
import { GenerationError, readGeneration } from "./generate";
import { post } from "./transport";

// Saved targets only navigate locally. Each one is checked again on click.
const target = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("day"), day: z.number().int() }),
  z.strictObject({
    kind: z.literal("transaction"),
    id: z.string().min(1).max(200),
  }),
]);
const answer = z.strictObject({
  title: z.string().max(200),
  summary: z.string().max(1500),
  facts: z
    .array(
      z.strictObject({
        label: z.string().max(300),
        value: z.string().max(300),
        detail: z.string().max(800).optional(),
        target: target.optional(),
      }),
    )
    .max(8),
  suggestions: z.array(z.string().max(500)).max(10),
});
const turn = z.strictObject({
  id: z.string().max(60),
  question: z.string().min(1).max(500),
  text: z.string().min(1).max(agentLimit),
  plan: agentPlan,
  results: z.array(answer).max(4),
  revision: z.number().int().nonnegative(),
  analysis: z.string().max(agentLimit).optional(),
  outcome: z.enum(["approved", "rejected", "expired"]).optional(),
  note: z.string().max(600).optional(),
  day: z.string().max(10),
  // Resolve "tomorrow" once. A null date marks a pending date clarification.
  extraSpendDate: dateSchema.nullable().optional(),
  extraSpendCurrency: z.string().refine(isCurrency).optional(),
  // The results were widened from the model's month to the full plan.
  wide: z.literal(true).optional(),
});
export type AgentTurn = z.infer<typeof turn>;
const transcript = z.array(turn).max(24);

// Conversations are local snapshots. A stored action is never an approval capability.
export function loadChat(scope: string): AgentTurn[] {
  const raw = privateStorage.getItem(prefix + scope);
  if (!raw) return [];
  return transcript.parse(JSON.parse(raw)).map((item) => {
    // Older snapshots kept the date alone. Recover the explicit unit so
    // "Update results" can correct the answer without rewriting history.
    if (item.extraSpendDate !== undefined && !item.extraSpendCurrency) {
      const unit = extraSpendingCurrency(item.question);
      if (unit) item.extraSpendCurrency = unit;
    }
    return item.plan.action && !item.outcome
      ? { ...item, outcome: "expired" as const }
      : item;
  });
}
export function saveChat(scope: string, turns: AgentTurn[]) {
  if (!turns.length) return privateStorage.removeItem(prefix + scope);
  privateStorage.setItem(
    prefix + scope,
    JSON.stringify(transcript.parse(turns.slice(-24))),
  );
}
export function clearChats(scope = "") {
  for (const key of privateStorage.keys()) {
    if (key.startsWith(prefix + scope)) privateStorage.removeItem(key);
  }
}

function searchRows(
  ledger: Ledger,
  text: string,
  month?: string,
): FinanceAnswer {
  const rows = ledger.transactions
    .filter(
      (row) =>
        (!month || row.date.startsWith(month)) &&
        row.label.toLowerCase().includes(text.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const currency = ledger.accountCurrency;
  let total: bigint | null = 0n;
  for (const row of rows) {
    const n = settledValue(row, currency);
    if (n === null) {
      total = null;
      break;
    }
    total += n;
  }
  return {
    title: "Ledger matches" + (month ? " · " + month : ""),
    summary: !rows.length
      ? "No transactions match “" + text + "”."
      : rows.length +
        " matching " +
        (rows.length === 1 ? "transaction" : "transactions") +
        " · " +
        (total === null
          ? "Rate needed for the total"
          : "net " + formatAmount(total, currency)) +
        (rows.length > 8 ? ". Showing the latest eight." : "."),
    facts: rows.slice(0, 8).map((row) => ({
      label: row.label,
      value: formatAmount(row.amount, row.currency),
      detail: row.date + " · " + row.status,
      target: { kind: "transaction", id: row.id },
    })),
    suggestions: [
      "Check my ledger for duplicate charges",
      "How much of my spending is recurring?",
    ],
  };
}

export function runTools(
  book: Store,
  plan: Scenario,
  request: AgentPlan,
  extraSpendDate?: string,
  extraSpendCurrency?: string,
) {
  const ledger = book[book.current].ledger;
  if (extraSpendDate)
    return [extraSpending(ledger, plan, extraSpendDate, extraSpendCurrency)];
  const results = request.tools.map((tool) =>
    queryFinance(ledger, plan, tool, request.month, book),
  );
  if (request.search && ledger.space === "Personal")
    results.unshift(searchRows(ledger, request.search, request.month));
  return results;
}

// Saved results are a snapshot. The same local reads on the current plan
// tell whether it has changed since, and refresh it without a model call.
export function rerunTools(book: Store, plan: Scenario, item: AgentTurn) {
  return runTools(
    book,
    plan,
    item.wide ? { ...item.plan, month: undefined } : item.plan,
    item.extraSpendDate ?? undefined,
    item.extraSpendCurrency,
  );
}

// Never reuse an opt-in excerpt, local calculations, proposal receipts, or
// responses based on a shared excerpt in subsequent model context. Outcomes
// of locally suggested next steps stay on the device too: only a turn whose
// proposal came from the model reports how it ended.
export function prepareTurn(
  selection: Selection,
  personal: boolean,
  question: string,
  turns: AgentTurn[],
  excerpt?: string,
): AgentInput {
  const history: AgentInput["history"] = excerpt
    ? []
    : turns.slice(-6).map(({ question, text, plan, outcome }) => ({
        question,
        reply: text.slice(0, 600),
        clarify: plan.clarify,
        tools: plan.tools,
        month: plan.month,
        chart: plan.chart,
        outcome: plan.action ? (outcome ?? "expired") : undefined,
      }));
  const input = {
    agent: true as const,
    selection,
    question,
    history,
    personal,
    today: localDay(),
    excerpt,
  };
  const size = () => new TextEncoder().encode(JSON.stringify(input)).length;
  while (history.length && size() > 15000) history.shift();
  if (size() > 16000)
    throw new GenerationError(
      "This excerpt is too long to share. Ask about a narrower period.",
    );
  return agentInput.parse(input);
}

export function sharePreview(results: FinanceAnswer[], details: boolean) {
  return results
    .map((item) =>
      [
        item.title,
        item.summary,
        ...(details
          ? item.facts.map((row) =>
              [row.label, row.value, row.detail].filter(Boolean).join(" · "),
            )
          : []),
      ].join("\n"),
    )
    .join("\n\n");
}

// Automatic explanations get just derived totals and dates from approved
// metrics. Never forward merchant names, free text, account names or sources.
const sharedMetrics = new Set([
  "Opening balance",
  "Projected closing balance",
  "Income",
  "Spending",
  "Lowest balance",
  "Reserve",
  "Net transfers",
  "Net change",
  "Savings target",
  "Planned contributions",
  "Shortfall without purchase",
  "Low at the limit",
]);
export function numericSummary(results: FinanceAnswer[]) {
  const lines = new Set<string>();
  for (const result of results) {
    for (const { label, value, detail } of result.facts) {
      if (
        !sharedMetrics.has(label) ||
        !/^(?:−)?(?:[A-Z]{3} |[A-Z]{0,3}\p{Sc})[\d,.]+$/u.test(value)
      )
        continue;
      const date = detail?.match(
        /^(?:After |By |First deposit )?(\d{4}-\d{2}-\d{2})(?: · |$)/,
      )?.[1];
      lines.add(label + " " + value + (date ? " on " + date : ""));
    }
  }
  return [...lines].join("\n");
}

function verifiedAmounts(text: string, source: string) {
  const amounts = (s: string) =>
    s.match(/[−-]?(?:\p{Sc}|[A-Z]{3} )\d+(?:[.,]\d+)*|\d+(?:[.,]\d+)*%/gu) ??
    [];
  const allowed = new Set(amounts(source));
  return amounts(text).every((item) => allowed.has(item));
}

export async function consult(
  input: AgentInput,
  signal: AbortSignal,
  progress: (text: string) => void,
) {
  const response = await post("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-What-If": "1" },
    body: JSON.stringify(input),
    signal,
  });
  const analysis = !!input.excerpt;
  const output = await readGeneration(
    response,
    signal,
    input.selection,
    (raw) => {
      // Never expose a half-written tool request or mount a preview action.
      const parsed = parseAgentReply(raw, analysis);
      if (
        parsed &&
        verifiedAmounts(parsed.text, input.excerpt ?? input.question)
      )
        progress(parsed.text);
    },
    agentLimit,
    true,
  );
  signal.throwIfAborted();
  const reply = parseAgentReply(output, analysis);
  if (!reply)
    throw new GenerationError(
      "The agent’s reply could not be verified. Nothing was changed.",
    );
  if (!verifiedAmounts(reply.text, input.excerpt ?? input.question)) {
    if (!analysis && (reply.plan.tools.length || reply.plan.action))
      return {
        ...reply,
        text: "I couldn’t verify a figure in the model’s explanation. Check the local calculation below.",
      };
    throw new GenerationError(
      "The model quoted a figure outside the supplied information. Check the local results.",
    );
  }
  return reply;
}
