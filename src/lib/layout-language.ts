import { mergeStatements } from "../../vendor/layout/core";

export const blocks = {
  verdict: 'VerdictBanner("purchase")',
  chart: 'CashTimeline("invoice")',
  options: 'OptionsCompare("rent")',
  split: 'SplitEditor("invoice")',
  price: 'PriceControl("purchase")',
  proof: 'ProofTrace("invoice")',
  draft: 'DraftCard("invoice")',
  change: 'ChangeNotice("renewal")',
  budget: 'SpendingLimit("account")',
  collection: 'PaymentTiming("receipts")',
  subscriptions: 'SubscriptionWatch("subscriptions")',
  spending: 'SpendingInsights("spending")',
  planner: 'PlanningTools("planner")',
  history: 'DecisionHistory("history")',
  accounts: 'AccountBalances("accounts")',
  reconcile: 'StatementCheck("statements")',
  ledger: 'LedgerTable("account")',
} as const;
export type Block = keyof typeof blocks;
const layouts = {
  purchase: ["verdict", "chart"],
  ledger: ["verdict", "chart", "ledger"],
  spending: ["verdict", "spending", "chart"],
  planner: ["verdict", "planner", "chart"],
  accounts: ["verdict", "accounts", "reconcile", "chart"],
  budget: ["verdict", "budget", "chart"],
  collection: ["verdict", "collection", "chart"],
  subscriptions: ["verdict", "subscriptions", "chart"],
  options: ["verdict", "options", "chart"],
  split: ["verdict", "split", "draft", "chart"],
  proof: ["verdict", "proof", "split", "draft", "chart"],
  price: ["verdict", "price", "chart"],
} as const;
export type View = keyof typeof layouts;
export function program(names: readonly Block[]) {
  return [
    "root = Decision([" + names.join(", ") + "])",
    ...names.map((k) => k + " = " + blocks[k]),
  ].join("\n");
}
export const layout = (view: View) => program(layouts[view]);

// A deliberately small subset of the layout language. Reject arbitrary calls, numeric
// props and even unreachable definitions before the runtime ever sees a patch.
function readLines(code: string, edit = false) {
  if (!code || code.length > 1800) return null;
  const seen = new Set<string>();
  const lines = code
    .trim()
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]/g, ""));
  for (const line of lines) {
    const name = line.split("=")[0];
    if (seen.has(name)) return null;
    seen.add(name);
    if (name === "root") {
      if (!/^root=Decision\(\[[a-z]+(,[a-z]+)*\]\)$/.test(line)) return null;
    } else if (
      !Object.hasOwn(blocks, name) ||
      (line !== name + "=" + blocks[name as Block] &&
        !(edit && line === name + "=null"))
    )
      return null;
  }
  return lines;
}

/** Both live previews and commits use the same block policy and merge rules. */
export function inspectLayout(code: string, previous?: string) {
  code = code
    .trim()
    .replace(/^```(?:[a-z][a-z0-9_-]{0,31})?\s*\n([\s\S]*?)\n```$/i, "$1")
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .join("\n");
  const patch = readLines(code, !!previous);
  if (!patch) return null;
  const merged = previous ? mergeStatements(previous, code) : code;
  const all = readLines(merged);
  const root = all?.find((s) => s.startsWith("root="));
  if (!root || !all) return null;
  const names = root.slice(root.indexOf("[") + 1, -2).split(",") as Block[];
  if (
    new Set(names).size !== names.length ||
    names[0] !== "verdict" ||
    !names.includes("chart") ||
    !names.every((k) => Object.hasOwn(blocks, k)) ||
    (names.includes("draft") && !names.includes("split")) ||
    (names.includes("price") &&
      (names.includes("split") || names.includes("options")))
  )
    return null;
  const resolved = names.filter((k) => all.includes(k + "=" + blocks[k]));
  if (
    resolved.length + 1 !== all.length ||
    patch.some((line) =>
      line.endsWith("=null")
        ? names.includes(line.split("=")[0] as Block)
        : !line.startsWith("root=") && !all.includes(line),
    )
  )
    return null;
  return { names, resolved };
}

export function validate(code: string, previous?: string) {
  const layout = inspectLayout(code, previous);
  if (!layout || layout.resolved.length !== layout.names.length) return null;
  return program(layout.names);
}

const personalOnly: Block[] = [
  "planner",
  "spending",
  "ledger",
  "collection",
  "accounts",
  "reconcile",
  "subscriptions",
  "budget",
];
const sampleOnly: Block[] = ["options", "split", "price", "proof", "draft"];
export function allowedFor(code: string, personal: boolean) {
  return !(personal ? sampleOnly : personalOnly).some((key) =>
    code.includes(blocks[key]),
  );
}

export function prompt(previous?: string, personal = false) {
  return [
    "Compose a valid decision layout using the grammar below. Return only the program. Never include code fences, amounts, text or other calls.",
    "The only assignments allowed are a root and these fixed lines, exactly as written:",
    ...Object.entries(blocks)
      .filter(
        ([, call]) => allowedFor(call, personal) && call !== blocks.change,
      )
      .map(([name, value]) => name + " = " + value),
    "Format the first line as root = Decision([verdict, chart]) with your chosen list. Include verdict first, chart last. Include each referenced definition once. Omit unused definitions.",
    personal
      ? "The user is planning with their own ledger. Use ledger for cash flow, bills, expenses or transaction lists. Use spending for categories, merchant analysis, monthly spending trends or spending rules. Use planner for FX stress tests, currency shocks, time off, interrupted income, hiring, payroll, debt repayment or savings goals. Use accounts for multiple accounts, bank balances or transfers. Use reconcile to compare a statement, check cleared payments or investigate a difference. Use subscriptions for subscriptions, recurring bills, scheduled renewals or cancellation savings. Use budget for purchase affordability, spending maximum or reserve questions. Use collection for changing when the client pays, a delayed invoice, a split, the minimum advance, payment request drafts, proof or payday scenarios. Combine these controls only when asked. Keep verdict first and chart last. Do not infer any record, currency, balance or date. The app binds the user's controls locally."
      : "For affordability use verdict, chart. For late payments or alternatives insert options. For fixed purchase date or payment request insert split, draft. For justification insert proof, split, draft. For maximum spend insert price alone between verdict and chart. Never combine price with options or split. Avoid unsupported actions.",
    "For approval, past decisions, comments or restoring a plan, include history. Only the user can confirm these actions.",
    previous
      ? "Incremental edit. Output only changed assignments and a new root. Reuse existing definitions by name. Previous program:\n" +
        previous
      : "Generate a complete first answer.",
  ].join("\n");
}
