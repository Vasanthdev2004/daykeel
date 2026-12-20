import { forecast } from "./forecast";
import { sample } from "./ledger";
import { layout } from "./layout-language";
import { original, type Scenario } from "./scenarios";
import { offerLimit, solve } from "./solver";

// A trial never borrows the current workspace, even when Studio is open.
const studio = sample();
const quote = original(studio);
const late = { ...quote, invoice: 19, locked: true };
const minimum = solve(studio, late);
if (minimum.reason !== "split") throw Error("Studio requires a split invoice");
export const minimumAdvance = minimum.early;

export type Trial =
  | { view: "purchase"; invoice: number }
  | { view: "split"; invoice: number; early: bigint }
  | { view: "counter"; invoice: number; early: bigint; more: boolean };

export const startTrial: Trial = { view: "purchase", invoice: quote.invoice };

function trialPlan(trial: Trial): Scenario {
  if (trial.view === "purchase") return { ...quote, invoice: trial.invoice };
  const plan = {
    ...late,
    invoice: trial.invoice,
    cap: trial.early,
    early: trial.early,
  };
  if (trial.view === "split") return plan;
  const limit = offerLimit(studio, plan);
  if (limit.kind !== "limit") throw Error("Studio requires a price limit");
  return {
    ...plan,
    offerBase: { price: quote.price },
    price: trial.more ? limit.price + 1n : limit.price,
  };
}

export function runTrial(trial: Trial) {
  const plan = trialPlan(trial);
  const result = forecast(studio, plan);
  if (result.blocked) throw Error("Missing Studio exchange rate");
  // The rent posting matters, even if an invoice clears later the same day.
  const rent = result.series.find((row) => row.id === "rent")!;
  return {
    plan,
    result,
    rent,
    reserve: studio.reserve,
    code: layout(trial.view),
  };
}
