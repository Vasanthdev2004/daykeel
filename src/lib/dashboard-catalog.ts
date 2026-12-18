import { tokenize } from "../../vendor/layout/parser/lexer";
import { parseExpression } from "../../vendor/layout/parser/expressions";
import type { ASTNode } from "../../vendor/layout/parser/ast";
import type { Dataset, Metric } from "./dashboard-data";

// One vocabulary for generation, stream validation and the controls in the view.
// Labels are local. The model only chooses the keys and how to lay them out.
export const seriesLabels = {
  balances: "Balance over time",
  cashflow: "Net cash flow",
  categories: "Spending by category",
  merchants: "Spending by merchant",
  accounts: "Account balances",
  renewals: "Renewal costs",
  bridge: "Balance changes",
  coverage: "Cash after commitments",
  activity: "Daily spending",
  transactions: "Transactions",
} as const satisfies Record<Dataset, string>;
export const metricLabels = {
  opening: "Opening balance",
  closing: "Closing balance",
  lowest: "Lowest balance",
  reserve: "Reserve",
  income: "Income",
  expenses: "Expenses",
  net: "Net change",
  gap: "Reserve shortfall",
  savings: "Spending saved",
} as const satisfies Record<Metric, string>;
export const chartLabels = {
  line: "Line",
  area: "Area",
  bar: "Bars",
  comparison: "Compare",
  donut: "Donut",
  pie: "Pie",
  segmented: "Segments",
  treemap: "Treemap",
  radial: "Radial",
  waterfall: "Waterfall",
  heatmap: "Heatmap",
  radar: "Radar",
  scatter: "Scatter",
  funnel: "Funnel",
  table: "Table",
} as const;
export type ChartStyle = keyof typeof chartLabels;
const shares: ChartStyle[] = [
  "donut",
  "bar",
  "segmented",
  "treemap",
  "pie",
  "radial",
  "table",
];
export const chartOptions: Record<Dataset, readonly ChartStyle[]> = {
  balances: ["area", "line", "comparison", "bar", "table"],
  cashflow: ["bar", "line", "area", "comparison", "table"],
  categories: [...shares, "radar"],
  merchants: [...shares, "radar"],
  renewals: shares,
  bridge: ["waterfall", "table"],
  activity: ["heatmap", "bar", "area", "line", "scatter", "table"],
  coverage: ["funnel", "table"],
  accounts: ["comparison", "bar", ...shares.filter((kind) => kind !== "bar")],
  transactions: ["table", "scatter"],
};
export const headings = {
  overview: "Overview",
  accounts: "Accounts",
  balances: "Balances",
  spending: "Spending",
  income: "Income",
  cashflow: "Cash flow",
  renewals: "Renewals",
  activity: "Activity",
  purchase: "Purchase",
  payments: "Payment timing",
  scenario: "Try a scenario",
  comparison: "Plan comparison",
  details: "Details",
} as const;
export const filterIds = ["period", "status"] as const;
export const sampleFields = [
  "price",
  "purchaseDate",
  "invoiceDate",
  "advance",
] as const;
export const personalFields = [
  "price",
  "purchaseDate",
  "payment",
  "payDate",
  "advance",
  "skipRenewals",
] as const;
export const allFields = [...new Set([...sampleFields, ...personalFields])];
export function keys<T extends object>(obj: T) {
  return Object.keys(obj) as (keyof T & string)[];
}
export const slots = {
  Dashboard: [
    "Section",
    "Grid",
    "Row",
    "Card",
    "Chart",
    "Metric",
    "Form",
    "FilterBar",
  ],
  Section: ["Grid", "Row", "Card", "Metric", "Chart", "Form"],
  Grid: ["Card", "Chart", "Metric"],
  Card: ["Row", "Metric", "Chart", "Form"],
  Row: ["Metric"],
  Chart: [],
  Metric: [],
  Form: [],
  FilterBar: [],
} as const;
export type Widget = keyof typeof slots;
export type WidgetNode = { name: Widget; values: string[]; refs: string[] };
export const maxNodes = 32;
export const maxLayoutLength = 1800;
export function previousLayout(t: { code: string; generated: boolean }) {
  return t.generated || isDashboard(t.code) ? t.code : undefined;
}
export const isDashboard = (code: string) => /\bDashboard\s*\(/.test(code);
// Suggested edits are only shown when their target is absent from the
// normalized program. Single-account samples have no other accounts to compare.
export function dashboardSuggestions(code: string, personal: boolean) {
  return [
    !code.includes("Form(") && "Add a scenario form",
    personal &&
      !code.includes('Chart("accounts"') &&
      "Compare account balances",
    !code.includes('"treemap"') && "Show spending as a treemap",
    !code.includes('Chart("transactions", "table")') &&
      "Add a transaction table",
    !code.includes("FilterBar(") && "Add period and status filters",
    !code.includes('"waterfall"') && "Show balance changes as a waterfall",
    !code.includes('"heatmap"') && "Add a daily spending heatmap",
  ]
    .filter((q): q is string => !!q)
    .slice(0, 3);
}
export const validId = (id: string) =>
  /^[a-z][a-z0-9]{0,15}$/.test(id) &&
  !["null", "false", "true", "constructor", "prototype", "undefined"].includes(
    id,
  );
export function widgetCall({ name, values, refs }: WidgetNode) {
  const literals = values.map((v) => JSON.stringify(v));
  const args =
    name === "Form" || name === "FilterBar"
      ? ["[" + literals.join(", ") + "]"]
      : literals;
  if (slots[name].length) args.push("[" + refs.join(", ") + "]");
  return name + "(" + args.join(", ") + ")";
}
function strings(args: ASTNode[]) {
  return args.map((arg) => (arg.k === "Str" ? arg.v : ""));
}
function unique(items: string[], max: number) {
  return (
    items.length > 0 &&
    items.length <= max &&
    new Set(items).size === items.length
  );
}
// Restrict the upstream expression parser to references and catalog strings.
// An exact round trip also rejects the parser's recovery for truncated input.
export function readWidget(body: string): WidgetNode | null {
  if (!/^[A-Z][A-Za-z]+\([a-zA-Z0-9",\[\]]+\)$/.test(body)) return null;
  const ast = parseExpression(tokenize(body));
  if (ast.k !== "Comp" || !Object.hasOwn(slots, ast.name)) return null;
  const name = ast.name as Widget;
  const args = ast.args.slice();
  let refs: string[] = [];
  if (slots[name].length) {
    const last = args.pop();
    if (last?.k !== "Arr") return null;
    refs = last.els.map((v) => (v.k === "Ref" ? v.n : ""));
    if (
      !unique(refs, name === "Row" || name === "Grid" ? 4 : 10) ||
      !refs.every(validId)
    )
      return null;
  }
  const values = strings(
    args.length === 1 && args[0].k === "Arr" ? args[0].els : args,
  );
  const [first, second] = values;
  switch (name) {
    case "Chart":
      if (
        values.length !== 2 ||
        !Object.hasOwn(chartOptions, first) ||
        !(chartOptions[first as Dataset] as readonly string[]).includes(second)
      )
        return null;
      break;
    case "Metric":
      if (values.length !== 1 || !Object.hasOwn(metricLabels, first))
        return null;
      break;
    case "Section":
    case "Card":
      if (values.length !== 1 || !Object.hasOwn(headings, first)) return null;
      break;
    case "Form":
    case "FilterBar": {
      const allowed: readonly string[] =
        name === "Form" ? allFields : filterIds;
      if (
        !unique(values, allowed.length) ||
        !values.every((v) => allowed.includes(v))
      )
        return null;
      break;
    }
    default:
      if (values.length) return null;
  }
  const node = { name, values, refs };
  return widgetCall(node).replaceAll(" ", "") === body ? node : null;
}

export function dashboardPrompt(personal: boolean) {
  return [
    "For dashboard, visualization, chart type, custom layout or form requests use the composable board below. Otherwise prefer the standard decision controls. Keep a previous board on edits unless switching views.",
    "Use root = Decision([verdict, board]) and board = Dashboard([a, b, c]) with any list of widgets. You may also place ordinary controls after board in root. The standard chart is optional with board. Define verdict as usual. Never combine board and counter.",
    "One assignment per line, root first. Reference children by bare lowercase IDs (a,b,c,d or n1,n2 etc), each exactly once. Use unique IDs distinct from standard controls. No inline calls, numbers, arbitrary labels or data. Put parents before children. At most 32 statements. On edits reuse IDs, output root and only changed definitions.",
    'Containers: Section("spending", [a, b]) groups widgets. Grid([a, b]) accepts 1-4 Chart/Card/Metric. Card("overview", [a, b]) accepts Metric, Row, Chart or Form. Row([a, b, c]) groups 1-4 Metric. No nested sections. Allowed Section and Card titles: ' +
      keys(headings).join(", ") +
      ".",
    'Metric("closing") options: ' +
      keys(metricLabels).join(", ") +
      '. Chart("dataset", "kind") allowed pairs:',
    ...keys(chartOptions).map((k) => k + ": " + chartOptions[k].join(", ")),
    'For linked filters add one FilterBar(["period", "status"]) directly in Dashboard. For editable assumptions add one Form with any ordered subset, e.g. Form(["price", "purchaseDate"]). Allowed fields: ' +
      (personal ? personalFields : sampleFields).join(", ") +
      (personal ? ". Include payment before payDate or advance." : "."),
    "Example dashboard program:",
    "root = Decision([verdict, board])",
    'verdict = VerdictBanner("purchase")',
    "board = Dashboard([a, b, c, d])",
    'a = FilterBar(["period", "status"])',
    "b = Row([e, f, g])",
    'e = Metric("income")',
    'f = Metric("expenses")',
    'g = Metric("closing")',
    "c = Grid([h, i])",
    'h = Chart("categories", "donut")',
    'i = Chart("balances", "line")',
    'd = Form(["price", "purchaseDate"])',
    "Choose only requested content. Adapt the dataset, chart type, order, form fields and grouping to the specific request.",
  ].join("\n");
}
