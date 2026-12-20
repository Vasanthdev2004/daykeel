import type { ChartStyle } from "./dashboard-catalog";
import type { Dataset } from "./dashboard-data";

/** The board's program: three figures, the balance line and, when the ledger
 * has enough to draw them, renewals and where the money goes. */
export function todayProgram(
  rows: (dataset: Dataset) => number,
  short: boolean,
  personalSpending: boolean,
  styles: Partial<Record<Dataset, ChartStyle>> = {},
) {
  const chart = (dataset: Dataset, defaultKind: ChartStyle) =>
    'Chart("' + dataset + '", "' + (styles[dataset] ?? defaultKind) + '")';
  const lines = [
    "a = Row([d, e, g])",
    'd = Metric("lowest")',
    'e = Metric("closing")',
    short ? 'g = Metric("gap")' : 'g = Metric("reserve")',
    "b = " + chart("balances", "area"),
  ];
  const extra: string[] = [];
  if (rows("renewals") >= 2) extra.push(chart("renewals", "bar"));
  const spending = personalSpending ? "merchants" : "categories";
  if (rows(spending) >= 2) extra.push(chart(spending, "donut"));
  if (extra.length === 2)
    lines.push("c = Grid([h, i])", "h = " + extra[0], "i = " + extra[1]);
  else if (extra.length === 1) lines.push("c = " + extra[0]);
  return [
    "root = Dashboard([a, b" + (extra.length ? ", c" : "") + "])",
    ...lines,
  ].join("\n");
}
