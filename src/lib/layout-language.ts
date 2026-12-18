import { mergeStatements } from "../../vendor/layout/core";

import {
  dashboardPrompt,
  isDashboard,
  maxLayoutLength,
  maxNodes,
  personalFields,
  sampleFields,
  readWidget,
  slots,
  validId,
  widgetCall,
  type Widget,
  type WidgetNode,
} from "./dashboard-catalog";

export const blocks = {
  verdict: 'VerdictBanner("purchase")',
  chart: 'CashTimeline("invoice")',
  options: 'OptionsCompare("rent")',
  split: 'SplitEditor("invoice")',
  price: 'PriceControl("purchase")',
  counter: 'Counteroffer("purchase")',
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
  counter: ["verdict", "counter", "chart"],
} as const;
export type View = keyof typeof layouts;
export function program(names: readonly Block[]) {
  return [
    "root = Decision([" + names.join(", ") + "])",
    ...names.map((k) => k + " = " + blocks[k]),
  ].join("\n");
}
export const layout = (view: View) => program(layouts[view]);

// The flat finance controls keep their fixed IDs. Dynamic widget references
// live under a single board, whose tree is type checked before materialization.
const isFixed = (id: string): id is Block => Object.hasOwn(blocks, id);
type Statement = { body: string; widget?: WidgetNode };
function readLines(code: string, prior?: Map<string, Statement>) {
  if (!code || code.length > maxLayoutLength) return null;
  const lines = new Map<string, Statement>();
  for (const raw of code.trim().split(/\r?\n/)) {
    if (!raw.trim()) continue;
    // Whitespace outside strings is insignificant. IDs cannot contain spaces.
    if (raw.replace(/"[A-Za-z0-9]+"/g, "").includes('"')) return null;
    const line = raw.replace(/[ \t]/g, "");
    const assignment = /^([a-z][a-z0-9]*)=([^=]+)$/.exec(line);
    if (!assignment) return null;
    const [, id, body] = assignment;
    if (!validId(id) || lines.has(id) || lines.size >= maxNodes) return null;
    if (body === "null" && prior?.has(id) && id !== "root") {
      lines.set(id, { body });
    } else if (id === "root") {
      if (!/^Decision\(\[[a-z]+(?:,[a-z]+)*\]\)$/.test(body)) return null;
      lines.set(id, { body });
    } else if (isFixed(id)) {
      if (body !== blocks[id]) return null;
      lines.set(id, { body });
    } else {
      const widget = readWidget(body);
      if (!widget || (id === "board") !== (widget.name === "Dashboard"))
        return null;
      lines.set(id, { body, widget });
    }
  }
  return lines.size ? lines : null;
}

function inspect(code: string, previous?: string) {
  if (code.length > maxLayoutLength) return null;
  code = code
    .trim()
    .replace(
      /^```(?:[a-z][a-z0-9_-]{0,31})?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i,
      "$1",
    )
    .trim();
  const prior = previous ? readLines(previous) : undefined;
  if (prior === null) return null;
  const patch = readLines(code, prior);
  if (!patch) return null;
  const all = previous ? readLines(mergeStatements(previous, code)) : patch;
  const root = all?.get("root");
  if (!root || !all) return null;
  const ids = root.body.slice(10, -2).split(",");
  const names = ids.filter(isFixed);
  const dashboard = ids.includes("board");
  if (
    ids[0] !== "verdict" ||
    new Set(ids).size !== ids.length ||
    ids.length !== names.length + Number(dashboard) ||
    (!dashboard && !names.includes("chart")) ||
    (names.includes("counter") &&
      (dashboard ||
        names.some(
          (k) => !["verdict", "change", "counter", "chart"].includes(k),
        ))) ||
    (names.includes("draft") && !names.includes("split")) ||
    (names.includes("price") &&
      (names.includes("split") || names.includes("options")))
  )
    return null;

  const seen = new Set(["root", ...names]);
  const widgets = new Map<string, WidgetNode>();
  const singletons = new Set<string>();
  let complete = true;
  function visit(id: string, parent?: Widget) {
    if (seen.has(id) || isFixed(id) || !validId(id))
      throw Error("Duplicate reference");
    seen.add(id);
    const node = all?.get(id)?.widget;
    if (!node) {
      complete = false;
      return;
    }
    if (parent && !(slots[parent] as readonly string[]).includes(node.name))
      throw Error("Invalid parent");
    if (node.name === "Form" || node.name === "FilterBar") {
      if (singletons.has(node.name)) throw Error("Duplicate control");
      singletons.add(node.name);
    }
    widgets.set(id, node);
    node.refs.forEach((child) => visit(child, node.name));
  }
  if (dashboard) visit("board");
  if (seen.size > maxNodes || [...all.keys()].some((id) => !seen.has(id)))
    return null;
  for (const [id, { body }] of patch) {
    if (body === "null" ? seen.has(id) : !all.has(id)) return null;
  }
  if (
    complete &&
    dashboard &&
    ![...widgets.values()].some(
      (w) => w.name === "Chart" || w.name === "Metric" || w.name === "Form",
    )
  )
    return null;
  const resolved = names.filter((id) => all.has(id));
  complete = complete && resolved.length === names.length;
  // Prune waiting branches only in a transient render. The commit requires
  // the complete graph, including every child of a nested position.
  function emit(id: string): string[] {
    if (isFixed(id)) {
      if (!all?.has(id) || (id === "draft" && !all.has("split"))) return [];
      return [id + " = " + blocks[id]];
    }
    const node = widgets.get(id);
    if (!node) return [];
    const children = node.refs.map(emit).filter((a) => a.length);
    if (node.refs.length && !children.length) return [];
    const refs = children.map((lines) => lines[0].split(" ")[0]);
    return [id + " = " + widgetCall({ ...node, refs }), ...children.flat()];
  }
  const children = ids.map(emit).filter((a) => a.length);
  const refs = children.map((lines) => lines[0].split(" ")[0]);
  const output = [
    "root = Decision([" + refs.join(", ") + "])",
    ...children.flat(),
  ].join("\n");
  if (output.length > maxLayoutLength) return null;
  return { names, resolved, complete, widgets, code: output };
}

export function inspectLayout(code: string, previous?: string) {
  try {
    return inspect(code, previous);
  } catch {
    return null;
  }
}

export function validate(code: string, previous?: string) {
  const parsed = inspectLayout(code, previous);
  return parsed?.complete ? parsed.code : null;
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
  if (isDashboard(code)) {
    const tree = inspectLayout(code);
    if (!tree) return false;
    const allowed: readonly string[] = personal ? personalFields : sampleFields;
    for (const node of tree.widgets.values()) {
      if (
        node.name === "Form" &&
        node.values.some((field) => !allowed.includes(field))
      )
        return false;
    }
    code = tree.code;
  }
  return !(personal ? sampleOnly : personalOnly).some((key) =>
    code.includes(blocks[key]),
  );
}

// The layout model returns this alone when the message is conversation, not a
// request about the plan. The app then hands the question to finance chat.
export const chatHandoff = "CHAT";
export function isChatHandoff(output: string) {
  return output.trim() === chatHandoff;
}

export function prompt(
  previous?: string,
  personal = false,
  dashboardOnly = false,
) {
  return [
    "Compose a valid decision layout for Daykeel using the grammar below. Return only the program. Never include code fences, amounts, text or other calls.",
    ...(dashboardOnly
      ? []
      : [
          "Exception: if the message is a greeting, thanks, small talk, a question about you or the app, or a general money concept that is not about this plan, its dates, payments, purchases or ledger, return exactly " +
            chatHandoff +
            " and nothing else. The app answers it in chat. Any question about this plan or the user's own figures still gets a layout.",
        ]),
    "For standard decisions use only a root and these fixed lines, exactly as written:",
    ...Object.entries(blocks)
      .filter(
        ([, call]) => allowedFor(call, personal) && call !== blocks.change,
      )
      .map(([name, value]) => name + " = " + value),
    "Format the first line as root = Decision([verdict, chart]) with your chosen list. Include verdict first, chart last. Include each referenced definition once. Omit unused definitions.",
    personal
      ? "The user is planning with their own ledger. Use ledger for cash flow, bills, expenses or transaction lists. Use spending for categories, merchant analysis, monthly spending trends or spending rules. Use planner for FX stress tests, currency shocks, time off, interrupted income, hiring, payroll, debt repayment or savings goals. Use accounts for multiple accounts, bank balances or transfers. Use reconcile to compare a statement, check cleared payments or investigate a difference. Use subscriptions for subscriptions, recurring bills, scheduled renewals or cancellation savings. Use budget for purchase affordability, spending maximum or reserve questions. Use collection for changing when the client pays, a delayed invoice, a split, the minimum advance, payment request drafts, proof or payday scenarios. Combine these controls only when asked. Keep verdict first and chart last. Do not infer any record, currency, balance or date. The app binds the user's controls locally."
      : "For affordability use verdict, chart. For late payments or alternatives insert options. For fixed purchase date or payment request insert split, draft. For justification insert proof, split, draft. For maximum spend insert price alone between verdict and chart. Never combine price with options or split. Avoid unsupported actions.",
    "Exception for a counteroffer: if a client limits their advance and the user asks for a budget, a cheaper item, or what they can spend with an advance, use exactly root = Decision([verdict, counter, chart]). Counteroffer includes its own offer, price, boundary proof and payment request. Use counter alone between verdict and chart. For a plain standalone spending limit or a minimum advance alone follow the earlier rules.",
    personal
      ? "For a client advance cap, limit or explanation of a shortfall, use collection even if the user asks why. It includes a reversible renewal test. Use counter only when the user also wants to change a purchase budget."
      : "For a client advance cap or limit and a question about why, use proof, split, draft unless the user asks for a different purchase budget.",
    "For approval, past decisions, comments or restoring a plan, include history. Only the user can confirm these actions.",
    dashboardPrompt(personal),
    previous
      ? "Incremental edit. Output only changed assignments and a new root. Reuse existing definitions by name. Previous program:\n" +
        previous
      : "Generate a complete first answer.",
    ...(dashboardOnly
      ? [
          "The user opened Compose dashboard. Always return a dashboard for this request, even for a short description. Use root = Decision([verdict, board]).",
        ]
      : []),
  ].join("\n");
}
