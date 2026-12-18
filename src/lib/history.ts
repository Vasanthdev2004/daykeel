import { spaces, type Ledger } from "./ledger";
import type { Decision, Workspace } from "./tools";
import { planningFocusSchema, type PlanningFocus } from "./planning";
import { z } from "zod";
import { forecast } from "./forecast";
import { rebasePlan, type Scenario } from "./scenarios";
import { receipt } from "./transactions";
import { formatAmount } from "./currencies";
import {
  allowedFor,
  blocks,
  inspectLayout,
  program,
  validate,
  type Block,
} from "./layout-language";

export const historyLimit = 20;
export type Version = {
  id: string;
  at: number;
  label: string;
  code: string;
  generated: boolean;
  lastPrompt?: string;
  plan: Scenario;
  revision: number;
  currency: string;
  kind: "edit" | "saved" | "approved" | "restore" | "answer";
  summary: string;
  key: string;
  state: "good" | "warning" | "bad";
  target?: { date: string; amount: bigint; currency: string };
};
export type DecisionNote = {
  id: string;
  at: number;
  text: string;
  revision: number;
};
export type Template = {
  name: string;
  code: string;
  personal: boolean;
  focus?: PlanningFocus;
};

export function hasAccountAmounts(p: Scenario) {
  const config = p.personal?.planning;
  return !!(p.price || config?.hiring || config?.savings || config?.debt);
}
export function describe(ledger: Ledger, plan: Scenario) {
  const f = forecast(ledger, plan);
  if (f.blocked)
    return {
      state: "warning" as const,
      summary: "Rate needed for " + f.blocked.label,
      key: "missing/" + f.blocked.id,
    };
  const money = (n: bigint) => formatAmount(n, ledger.accountCurrency);
  // Track the dated balances as well as the closing amount. A pair of
  // offsetting entries can leave the close unchanged but make a bill unsafe.
  let hash = 2166136261;
  for (const p of f.series) {
    const text = [p.id, p.day, p.delta, p.status].join("/");
    for (let i = 0; i < text.length; i++)
      hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return {
    state: f.breach ? ("bad" as const) : ("good" as const),
    summary:
      money(f.final) +
      " closing · " +
      (f.breach
        ? money(f.gap) + " below reserve"
        : "Low " + money(f.lowest.balance)),
    key: [
      ledger.accountCurrency,
      ledger.reserve,
      f.final,
      f.lowest.balance,
      f.breach?.day,
      hash,
    ].join("/"),
  };
}
function version(
  w: Workspace,
  t: Decision,
  kind: Version["kind"],
  label: string,
): Version {
  const l = w.ledger;
  const payment = t.plan.personal?.paymentId
    ? receipt(l.transactions, t.plan.personal.paymentId)
    : undefined;
  return {
    id: crypto.randomUUID(),
    at: Date.now(),
    kind,
    label: label.slice(0, 90),
    revision: l.revision,
    currency: l.accountCurrency,
    code: t.code,
    generated: t.generated,
    lastPrompt: t.lastPrompt,
    plan: t.plan,
    ...describe(l, t.plan),
    ...(payment
      ? {
          target: {
            currency: payment.currency,
            date: payment.date,
            amount: payment.amount,
          },
        }
      : {}),
  };
}
export function checkpoint(
  w: Workspace,
  t: Decision,
  kind: Version["kind"],
  label: string,
): Decision {
  const point = version(w, t, kind, label);
  return {
    ...t,
    restores: [point, ...(t.restores ?? [])].slice(0, historyLimit),
  };
}
// Browsing planner tabs does not change the financial plan.
export function sameAssumptions(a: Scenario, b: Scenario) {
  if (a === b) return true;
  const key = (p: Scenario) =>
    JSON.stringify(p, (k, value) => {
      if (k === "baseRevision" || k === "focus") return;
      if (
        k === "planning" &&
        !Object.keys(value ?? {}).some(
          (k) => k !== "focus" && value[k] !== undefined,
        )
      )
        return;
      if (typeof value === "bigint") return value.toString();
      if (value && typeof value === "object" && !Array.isArray(value))
        return Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        );
      return value;
    });
  return key(a) === key(b);
}
export function trackEdit(
  w: Workspace,
  t: Decision,
  after: Decision,
  generated = after.generated && t.lastPrompt !== after.lastPrompt,
) {
  if (
    !generated &&
    sameAssumptions(t.plan, after.plan) &&
    t.code === after.code &&
    t.lastPrompt === after.lastPrompt
  )
    return after;
  const recorded = checkpoint(
    w,
    t,
    "edit",
    generated ? "Before follow-up" : "Before edit",
  );
  const next = { ...after, restores: recorded.restores };
  return generated
    ? checkpoint(w, next, "answer", after.lastPrompt || "Generated answer")
    : next;
}
export function reviewPoint(ledger: Ledger, v: Version) {
  if (
    (ledger.space === "Personal") !== !!v.plan.personal ||
    !allowedFor(v.code, !!v.plan.personal) ||
    v.currency !== ledger.accountCurrency
  )
    return null;
  const total = spaces[ledger.space].income;
  if ((v.plan.cap ?? total) > total || v.plan.early > (v.plan.cap ?? total))
    return null;
  const { plan, pruned } = rebasePlan(ledger, v.plan, v.target);
  try {
    const result = describe(ledger, plan);
    return { plan, result, pruned, stale: pruned || result.key !== v.key };
  } catch {
    return null;
  }
}
export function restorePoint(
  w: Workspace,
  t: Decision,
  v: Version,
): Decision | null {
  const review = reviewPoint(w.ledger, v);
  if (!review) return null;
  const before = checkpoint(w, t, "restore", "Before restoring " + v.label);
  const restored = {
    ...before,
    plan: review.plan,
    code: v.code,
    generated: v.generated,
    lastPrompt: v.lastPrompt,
    prior: undefined,
    seen: w.ledger.revision,
  };
  // A historical split must not unlock a client request against new facts.
  if (review.stale && (review.plan.early || review.plan.personal?.advance)) {
    return {
      ...restored,
      seen: Math.max(0, w.ledger.revision - 1),
      prior: {
        key: v.key,
        summary: v.summary,
        source: "Restored against updated ledger",
      },
    };
  }
  return restored;
}
export function adoptionBlock(w: Workspace, t: Decision) {
  if (t.plan.personal?.planning?.fx)
    return "Clear the FX stress test before approving this plan.";
  if (t.seen !== w.ledger.revision)
    return "Review the changes to this decision before approving it.";
  if (forecast(w.ledger, t.plan).blocked)
    return "Resolve missing rates before approving this plan.";
  return null;
}
export function adopt(w: Workspace, t: Decision): Workspace | null {
  const source = w.tools.find((d) => d.id === t.id);
  if (!source || source !== t || adoptionBlock(w, t)) return null;
  const parent = w.tools.find((d) => d.id === t.origin) ?? t;
  const old = checkpoint(w, parent, "edit", "Before approval");
  const next = checkpoint(
    w,
    {
      ...old,
      plan: { ...t.plan, baseRevision: w.ledger.revision },
      code: t.code,
      generated: t.generated,
      lastPrompt: t.lastPrompt,
      seen: w.ledger.revision,
      prior: undefined,
    },
    "approved",
    parent === t ? "Approved plan" : "Adopted " + t.name,
  );
  return {
    ...w,
    active: parent.id,
    tools: w.tools.map((d) =>
      d === parent ? { ...next, approved: next.restores![0] } : d,
    ),
  };
}

// Templates carry a list of registered controls. Neither free text nor
// private record identifiers enter a portable template.
export function templateText(
  code: string,
  personal: boolean,
  focus?: PlanningFocus,
) {
  if (!validate(code) || !allowedFor(code, personal)) return null;
  const controls = inspectLayout(code)!.names.filter((k) => k !== "change");
  const selected = controls.includes("planner")
    ? planningFocusSchema.safeParse(focus).data
    : undefined;
  return JSON.stringify(
    {
      version: 1,
      scope: personal ? "personal" : "sample",
      controls,
      focus: selected,
    },
    null,
    2,
  );
}
const portable = z.strictObject({
  version: z.literal(1),
  scope: z.enum(["personal", "sample"]),
  controls: z
    .array(z.enum(Object.keys(blocks) as [Block, ...Block[]]))
    .max(Object.keys(blocks).length),
  focus: planningFocusSchema.optional(),
});
export function parseTemplate(raw: string, personal: boolean) {
  if (raw.length > 2048) return null;
  try {
    const data = portable.parse(JSON.parse(raw));
    if (
      data.scope !== (personal ? "personal" : "sample") ||
      data.controls.includes("change") ||
      (data.focus && !data.controls.includes("planner"))
    )
      return null;
    const code = program(data.controls);
    return validate(code) && allowedFor(code, personal)
      ? { code, focus: data.focus }
      : null;
  } catch {
    return null;
  }
}
export function readTemplate(raw: string, personal: boolean) {
  return parseTemplate(raw, personal)?.code ?? null;
}
