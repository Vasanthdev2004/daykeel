import { chartLabels, isDashboard, seriesLabels } from "./dashboard-catalog";
import type { Dataset } from "./dashboard-data";
import { inspectLayout, type Block } from "./layout-language";
import type { PlanningFocus } from "./planning";

const names: Record<Block, string> = {
  verdict: "Verdict",
  change: "Changes",
  chart: "Timeline",
  options: "Options",
  split: "Split",
  price: "Price",
  counter: "Counteroffer",
  proof: "Proof",
  draft: "Draft",
  ledger: "Ledger",
  accounts: "Accounts",
  reconcile: "Statements",
  subscriptions: "Subscriptions",
  collection: "Payment timing",
  spending: "Spending",
  budget: "Budget",
  planner: "Future plans",
  history: "History",
};

// Only describe normalized programs from the layout validator or its preview.
// During a stream the fixed controls can arrive before the required timeline,
// so a preview need not yet be a complete program.
export function layoutSummary(code: string, focus?: PlanningFocus) {
  const parsed = isDashboard(code) ? inspectLayout(code) : null;
  if (parsed?.widgets.size) {
    const widgets = [...parsed.widgets.values()];
    const labels = widgets.map(({ name, values }) =>
      name === "Chart"
        ? seriesLabels[values[0] as Dataset] +
          " (" +
          chartLabels[values[1] as keyof typeof chartLabels] +
          ")"
        : name === "Form"
          ? "Scenario form"
          : name === "Metric"
            ? "Metrics"
            : name === "FilterBar"
              ? "Filters"
              : null,
    );
    const charts = widgets.filter((w) => w.name === "Chart").length;
    const metrics = widgets.filter((w) => w.name === "Metric").length;
    return {
      brief: [
        metrics && metrics + (metrics === 1 ? " metric" : " metrics"),
        charts && charts + (charts === 1 ? " chart" : " charts"),
        widgets.some((w) => w.name === "FilterBar") && "Filters",
        widgets.some((w) => w.name === "Form") && "Form",
      ]
        .filter(Boolean)
        .join(" · "),
      full: ["Dashboard", ...new Set(labels.filter(Boolean))].join(" · "),
    };
  }
  const full = code
    .split("\n")
    .map((line) => line.split(" ")[0])
    .filter((k): k is Block => Object.hasOwn(names, k) && k !== "change")
    .map((k) =>
      k === "planner" && focus
        ? {
            fx: "FX stress",
            leave: "Unpaid leave",
            debt: "Debt",
            hiring: "Hiring",
            savings: "Savings",
          }[focus]
        : names[k],
    )
    .join(" · ");
  return { brief: full, full };
}
