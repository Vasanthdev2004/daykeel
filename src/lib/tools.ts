import { sampleDraft, type DraftLanguage } from "./drafts";
import { interpret, mentionsClientLimit } from "./instructions";
import { planningFocusSchema, planningSchema } from "./planning";
import {
  type Version,
  type DecisionNote,
  type Template,
  hasAccountAmounts,
  historyLimit,
} from "./history";
import { spendingKey, spendingReport, scheduledBills } from "./spending";
import { previewLayout } from "./layout-preview";
import { isDashboard, previousLayout } from "./dashboard-catalog";
import { z } from "zod";
import { sample, spaces, type Ledger, type Space } from "./ledger";
import {
  basketSchema,
  clientLimit,
  original,
  rebasePlan,
  setClientLimit,
  type Scenario,
} from "./scenarios";
import {
  allowedFor,
  blocks,
  layout,
  program,
  validate,
  type View,
} from "./layout-language";
import {
  dateSchema,
  type Transaction,
  transactionsSchema,
  receipt,
} from "./transactions";
import { subscriptions, subscriptionCost, subscriptionKey } from "./recurring";
import { forecast } from "./forecast";
import { isCurrency, formatAmount } from "./currencies";
import { solveAdvance } from "./advance";
import { maximumPrice, offerLimit, solve } from "./solver";
import { money } from "./money";
import { ledgerKey, privateStorage } from "./vault-storage";
import { scorecardSchema, type DecisionScorecard } from "./scorecard";

export type Decision = {
  scorecard?: DecisionScorecard;
  origin?: string;
  restores?: Version[];
  approved?: Version;
  notes?: DecisionNote[];
  id: string;
  name: string;
  question: string;
  plan: Scenario;
  code: string;
  pinned: boolean;
  seen: number;
  prior?: { key: string; summary: string; source: string; rowId?: string };
  generated: boolean;
  lastPrompt?: string;
};
export type Workspace = {
  ledger: Ledger;
  tools: Decision[];
  active: string;
  counter: number;
};
// The current real workspace uses the original v1 account slots. A switch
// parks the whole group, including its active account and local templates.
type AccountGroup = {
  templates?: Template[];
  Personal: Workspace;
  otherAccounts?: Workspace[];
};
type WorkspaceIdentity = { id: string; name: string };
export type StoredWorkspace = WorkspaceIdentity & AccountGroup;
export type Store = AccountGroup & {
  current: Space;
  activeWorkspace?: WorkspaceIdentity;
  otherWorkspaces?: StoredWorkspace[];
  Studio: Workspace;
  Household: Workspace;
};
export function workspace(space: Space): Workspace {
  const ledger = sample(space);
  const item = spaces[space].item;
  function tool(
    id: string,
    name: string,
    question: string,
    view: View,
    invoice: number,
  ): Decision {
    return {
      id,
      name,
      question,
      plan: { ...original(ledger), invoice },
      code: layout(view),
      pinned: false,
      seen: 0,
      generated: false,
    };
  }
  if (space === "Personal")
    return {
      ledger,
      active: "purchase",
      counter: 0,
      tools: [
        tool(
          "purchase",
          "Cash flow",
          "Will my balance cover my commitments?",
          "ledger",
          5,
        ),
        tool(
          "limit",
          "Spending limit",
          "How much can I safely spend?",
          "budget",
          5,
        ),
        tool(
          "timing",
          "Payment timing",
          "What if an expected payment comes in late?",
          "collection",
          5,
        ),
        tool(
          "accounts",
          "Accounts & statements",
          "Do my accounts match my statements?",
          "accounts",
          5,
        ),
        tool(
          "spending",
          "Spending analysis",
          "How is my spending changing by category and merchant?",
          "spending",
          5,
        ),
        tool(
          "planner",
          "Future plans",
          "How would a change in my plans affect cash flow?",
          "planner",
          5,
        ),
        tool(
          "subscriptions",
          "Subscriptions",
          "Which subscriptions are coming up?",
          "subscriptions",
          5,
        ),
      ],
    };
  return {
    ledger,
    active: "purchase",
    counter: 0,
    tools: [
      tool(
        "purchase",
        item + " purchase",
        "Can I buy the " +
          money(spaces[space].price, "JPY") +
          " " +
          item.toLowerCase() +
          " on March 8 and always keep $800?",
        "purchase",
        5,
      ),
      tool(
        "timing",
        "Late payment",
        "What if the client pays late?",
        "options",
        19,
      ),
      tool("limit", "Spending limit", "How much can I spend?", "price", 19),
    ],
  };
}
export function initial(): Store {
  return {
    current: "Studio",
    Studio: workspace("Studio"),
    Personal: workspace("Personal"),
    Household: workspace("Household"),
  };
}

// Compare the decision's answer with the last reviewed result. A metadata
// edit or irrelevant transaction should never ask the user to review again.
export function answer(ledger: Ledger, t: Decision) {
  const f = forecast(ledger, t.plan);
  const display = (amount: bigint) =>
    formatAmount(amount, ledger.accountCurrency);
  if (t.code.includes(blocks.spending)) {
    const report = spendingReport(ledger, {
      skipped: t.plan.personal?.skipped,
    });
    const cost = report.total;
    return {
      key:
        ledger.accountCurrency + spendingKey(report.rows, ledger.categoryRules),
      summary: cost === null ? "Rate needed" : display(cost) + " spending",
    };
  }
  if (t.code.includes(blocks.subscriptions)) {
    const { suggestions, planned } = subscriptions(ledger.transactions);
    const bills = scheduledBills(ledger.transactions);
    const included = [...planned, ...bills].filter(
      (row) => !t.plan.personal?.skipped?.includes(row.id),
    );
    const cost = subscriptionCost(included, ledger.accountCurrency);
    return {
      key:
        subscriptionKey(ledger.transactions, ledger.accountCurrency) +
        (bills.length ? spendingKey(bills) : ""),
      summary:
        (cost === null ? "Rate needed" : display(cost) + " planned") +
        " · " +
        suggestions.length +
        " to review",
    };
  }
  if (f.blocked)
    return {
      key: "blocked-" + f.blocked.id,
      summary: "Rate needed for " + f.blocked.label,
    };
  const risk = f.breach ? [f.breach.day, f.gap] : ["ok"];
  if (t.code.includes(blocks.counter)) {
    const bound = offerLimit(ledger, t.plan);
    if (bound.kind === "invalid")
      return { key: "invalid-offer", summary: "Review payment terms" };
    const price = bound.kind === "limit" ? bound.price : null;
    return {
      key: [
        "offer",
        ...risk,
        price,
        f.lowest.balance,
        f.final,
        ledger.reserve,
        t.plan.personal?.advance?.date,
        t.plan.personal?.limits
          ?.map((v) => [v.paymentId, v.amount].join(":"))
          .join(","),
        t.plan.personal?.skipped?.join(","),
      ].join("/"),
      summary:
        price === null
          ? "No affordable purchase"
          : formatAmount(
              price,
              t.plan.personal ? ledger.accountCurrency : "JPY",
            ) + " limit",
    };
  }
  if (t.code.includes(blocks.budget) || t.code.includes(blocks.price)) {
    const limit = maximumPrice(ledger, t.plan);
    return {
      key: [...risk, limit].join("/"),
      summary:
        limit === null
          ? "No available spending"
          : formatAmount(
              limit,
              ledger.space === "Personal" ? ledger.accountCurrency : "JPY",
            ) + " limit",
    };
  }
  const offer =
    ledger.space === "Personal" &&
    (t.code.includes(blocks.collection) || t.plan.personal?.advance)
      ? solveAdvance(ledger, t.plan)
      : null;
  const solution = ledger.space === "Personal" ? null : solve(ledger, t.plan);
  const early = solution?.reason === "split" ? solution.early : null;
  return {
    key: [
      ...risk,
      f.final,
      f.lowest.balance,
      early,
      offer?.date,
      offer?.amount,
      offer?.limit,
      offer?.remainder,
      offer?.due,
    ].join("/"),
    summary:
      (offer?.atLimit && offer.limit !== null
        ? formatAmount(offer.limit, offer.transaction.currency) + " cap · "
        : offer
          ? formatAmount(offer.amount, offer.transaction.currency) + " early · "
          : "") +
      display(f.final) +
      " closing balance" +
      (f.breach ? " · " + display(f.gap) + " below reserve" : ""),
  };
}

export type LedgerPatch = Partial<
  Pick<
    Ledger,
    | "rates"
    | "reserve"
    | "renewal"
    | "transactions"
    | "opening"
    | "categoryRules"
    | "autoRates"
    | "accountCurrency"
  >
>;
export function updateLedger(
  w: Workspace,
  patch: LedgerPatch,
  description?: string,
) {
  if (patch.categoryRules && Object.keys(patch).length === 1)
    return {
      ...w,
      ledger: { ...w.ledger, categoryRules: patch.categoryRules },
    };
  if (patch.autoRates !== undefined && Object.keys(patch).length === 1)
    return { ...w, ledger: { ...w.ledger, autoRates: patch.autoRates } };
  if (
    patch.accountCurrency !== undefined &&
    (w.ledger.space !== "Personal" ||
      !isCurrency(patch.accountCurrency) ||
      w.ledger.transactions.length ||
      w.ledger.statements?.length ||
      w.ledger.opening ||
      w.ledger.reserve ||
      w.tools.some((t) => hasAccountAmounts(t.plan)))
  )
    return w;
  const revision = w.ledger.revision + 1;
  const ledger = {
    ...w.ledger,
    ...patch,
    revision,
    renewalRevision: patch.renewal ? revision : w.ledger.renewalRevision,
  };
  const old = w.ledger.transactions;
  const changed = patch.transactions?.filter((tx) => !old.includes(tx)) ?? [];
  const removed =
    patch.transactions &&
    old.find((tx) => !ledger.transactions.some((row) => row.id === tx.id));
  const row = changed[0] ?? removed;
  const source =
    changed.length > 1
      ? changed.length +
        (changed.every((tx) => old.some((o) => o.id === tx.id))
          ? " transactions updated"
          : " transactions imported")
      : row
        ? (removed ? "Removed " : "") + row.label + " · " + row.date
        : patch.opening !== undefined
          ? "Opening balance changed"
          : patch.reserve !== undefined
            ? "Reserve changed"
            : patch.rates
              ? "Exchange rates changed"
              : "Bill changed";
  const tools = w.tools.map((t) => {
    const payment = t.plan.personal?.paymentId;
    const plan =
      patch.transactions && t.plan.personal
        ? rebasePlan(
            ledger,
            t.plan,
            payment ? receipt(old, payment) : undefined,
          ).plan
        : t.plan;
    const next = { ...t, plan };
    const clean = { ...next, seen: revision, prior: undefined };
    if (
      !t.pinned &&
      !t.approved &&
      !t.plan.early &&
      !t.plan.personal?.advance &&
      !t.plan.personal?.limits?.length &&
      t.seen === w.ledger.revision
    )
      return clean;
    const prior =
      t.seen !== w.ledger.revision && t.prior ? t.prior : answer(w.ledger, t);
    const current = answer(ledger, next);
    if (current.key === prior.key) return clean;
    if (t.prior && current.key === answer(w.ledger, t).key) return next;
    return {
      ...next,
      prior: {
        key: prior.key,
        summary: prior.summary,
        source: description ?? source,
        rowId: changed.length === 1 ? row?.id : undefined,
      },
    };
  });
  return { ...w, ledger, tools };
}

export function duplicate(w: Workspace, source: Decision, name?: string) {
  const counter = w.counter + 1;
  const active = "copy-" + counter;
  const tool = {
    ...source,
    origin: w.tools.includes(source) ? (source.origin ?? source.id) : undefined,
    approved: undefined,
    restores: undefined,
    notes: undefined,
    scorecard: undefined,
    id: active,
    name: name || source.name + " · " + counter,
    plan: { ...source.plan, baseRevision: w.ledger.revision },
    pinned: false,
  };
  return { ...w, counter, active, tools: [...w.tools, tool] };
}

export function displayCode(t: Decision, ledger: Ledger) {
  if (t.seen === ledger.revision || t.code.includes("ChangeNotice"))
    return t.code;
  return (
    t.code.replace("verdict, ", "verdict, change, ") +
    "\n" +
    program(["change"]).split("\n")[1]
  );
}

export function ask(
  t: Decision,
  question: string,
  response: string,
  ledger?: Ledger,
): Decision | null {
  const code = validate(response, previousLayout(t));
  return code ? projectDecision(t, question, code, ledger) : null;
}

/** Capture the price once for both a generated follow-up and a local switch.
 * Quotes are part of a scenario, never of the source ledger or template. */
export function planForLayout(plan: Scenario, code: string): Scenario {
  if (!code.includes(blocks.counter)) {
    if (
      !plan.offerBase ||
      (plan.price > 0n && plan.price !== plan.offerBase.price)
    )
      return plan;
    const next = { ...plan };
    delete next.offerBase;
    return next;
  }
  return {
    ...plan,
    offerBase: {
      price: plan.offerBase?.price ?? plan.price,
      date: plan.personal?.advance?.date ?? plan.offerBase?.date,
    },
  };
}

// The preview uses exactly the same plan edits as the final render. It is
// transient and can never be passed to save() or committed to undo history.
export function previewDecision(
  t: Decision,
  question: string,
  partial: string,
  ledger?: Ledger,
) {
  const code = previewLayout(partial, previousLayout(t));
  return code ? projectDecision(t, question, code, ledger) : null;
}

function projectDecision(
  t: Decision,
  question: string,
  code: string,
  ledger?: Ledger,
): Decision | null {
  if (!allowedFor(code, !!t.plan.personal)) return null;
  // A dashboard instruction edits presentation only. Applying a generated
  // form is a separate local gesture that rechecks the current ledger.
  const limit = mentionsClientLimit(question);
  if (limit && isDashboard(code)) return null;
  let plan = isDashboard(code)
    ? t.plan
    : interpret(question, code, t.plan, ledger);
  if (limit && plan?.personal && code.includes(blocks.counter)) {
    const row = ledger && receipt(ledger.transactions, plan.personal.paymentId);
    if (!row) return null;
    plan = setClientLimit(plan, row, plan.personal.advance?.amount ?? 0n);
  }
  return plan
    ? {
        ...t,
        code,
        plan: planForLayout(plan, code),
        generated: true,
        lastPrompt: question,
      }
    : null;
}

export function proposal(
  l: Ledger,
  p: Scenario,
  language: DraftLanguage = "en",
) {
  const answer = solve(l, p);
  if (answer.reason !== "split") return null;
  return sampleDraft(
    spaces[l.space].income,
    answer.early,
    answer.remainder,
    p.invoice,
    language,
  );
}

const day = z.number().int().min(1).max(31);
const amount = z.bigint().nonnegative();
const revision = z.number().int().nonnegative();
const space = z.enum(["Studio", "Household", "Personal"]);
const scenarioSchema = z.object({
  basket: basketSchema.optional(),
  offerBase: z
    .object({ price: amount, date: dateSchema.optional() })
    .optional(),
  personal: z
    .object({
      planning: planningSchema.optional(),
      spendOn: dateSchema.optional(),
      advance: z.object({ date: dateSchema, amount }).optional(),
      limits: z
        .array(
          z.object({
            paymentId: z.string().min(1).max(100),
            currency: z.string().refine(isCurrency),
            amount,
          }),
        )
        .max(500)
        .refine(
          (rows) =>
            new Set(rows.map((row) => row.paymentId)).size === rows.length,
        )
        .optional(),
      paymentId: z.string().optional(),
      payOn: dateSchema.optional(),
      skipped: z.array(z.string()).optional(),
    })
    .optional(),
  invoice: day,
  purchase: day,
  price: amount,
  locked: z.boolean(),
  early: amount,
  cap: amount.nullable(),
  baseRevision: revision,
});
const validCode = z.string().refine((code) => validate(code) === code);
const versionSchema = z.object({
  id: z.string(),
  at: revision,
  label: z.string().max(90),
  revision,
  currency: z.string().refine(isCurrency),
  code: validCode,
  generated: z.boolean(),
  lastPrompt: z.string().optional(),
  plan: scenarioSchema,
  kind: z.enum(["edit", "saved", "approved", "restore", "answer"]),
  target: z
    .object({
      date: dateSchema,
      amount,
      currency: z.string().refine(isCurrency),
    })
    .optional(),
  summary: z.string(),
  key: z.string(),
  state: z.enum(["good", "warning", "bad"]),
});
const workspaceSchema = z.object({
  ledger: z.object({
    space,
    accountId: z.string().min(1).max(64).optional(),
    accountName: z.string().trim().min(1).max(42).optional(),
    categoryRules: z
      .array(
        z.object({
          merchant: z.string().trim().min(1).max(80),
          category: z.string().trim().min(1).max(40),
        }),
      )
      .max(100)
      .optional(),
    autoRates: z.boolean().optional(),
    statements: z
      .array(
        z.object({
          date: dateSchema,
          closing: z.bigint(),
          signature: z.string().min(1),
        }),
      )
      .optional(),
    accountCurrency: z.string().refine(isCurrency).default("USD"),
    transactions: transactionsSchema.default([]),
    opening: z.bigint().default(0n),
    revision,
    renewal: z.boolean(),
    renewalRevision: revision.default(0),
    rates: z.object({ eur: z.string(), jpy: z.string() }),
    reserve: amount,
  }),
  active: z.string(),
  counter: revision,
  tools: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      question: z.string(),
      lastPrompt: z.string().optional(),
      generated: z.boolean(),
      pinned: z.boolean(),
      seen: revision,
      prior: z
        .object({
          key: z.string(),
          summary: z.string(),
          source: z.string(),
          rowId: z.string().optional(),
        })
        .optional(),
      code: validCode,
      plan: scenarioSchema,
      origin: z.string().optional(),
      scorecard: scorecardSchema.optional().catch(undefined),
      notes: z
        .array(
          z.object({
            id: z.string(),
            at: revision,
            text: z.string().max(600),
            revision,
          }),
        )
        .max(100)
        .optional()
        .catch(undefined),
      restores: z
        .array(versionSchema.optional().catch(undefined))
        .transform((points) =>
          points.filter((v): v is Version => !!v).slice(0, historyLimit),
        )
        .optional()
        .catch(undefined),
      approved: versionSchema.optional().catch(undefined),
    }),
  ),
});
const accountFields = {
  templates: z
    .array(
      z
        .object({
          name: z.string().trim().min(1).max(42),
          focus: planningFocusSchema.optional(),
          code: validCode,
          personal: z.boolean(),
        })
        .refine((t) => allowedFor(t.code, t.personal)),
    )
    .max(30)
    .optional()
    .catch(undefined),
  Personal: workspaceSchema,
  otherAccounts: z.array(workspaceSchema).optional(),
};
const customId = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
const groupName = z.string().trim().min(1).max(42);
export const workspaceNameKey = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const stored = z.object({
  ...accountFields,
  current: space,
  Personal: workspaceSchema.default(() => workspace("Personal")),
  activeWorkspace: z.object({ id: customId, name: groupName }).optional(),
  otherWorkspaces: z
    .array(
      z.object({
        id: z.union([customId, z.literal("Personal")]),
        name: groupName,
        ...accountFields,
      }),
    )
    .optional(),
  Studio: workspaceSchema,
  Household: workspaceSchema,
});

// Only persistence and backup validation should walk inactive accounts.
// Normal account operations, transfers and AI queries stay within one group.
export function storedAccountGroups(store: Store) {
  const selected = store.activeWorkspace ?? {
    id: "Personal",
    name: "Personal",
  };
  return [
    { ...selected, accounts: [store.Personal, ...(store.otherAccounts ?? [])] },
    ...(store.otherWorkspaces ?? []).map(
      ({ id, name, Personal, otherAccounts }) => ({
        id,
        name,
        accounts: [Personal, ...(otherAccounts ?? [])],
      }),
    ),
  ];
}

function validateWorkspaceGroups(store: Store) {
  if (store.activeWorkspace && store.current !== "Personal")
    throw Error("Invalid workspace selection");
  const ids = new Set<string>();
  const names = new Set(Object.keys(spaces).map(workspaceNameKey));
  const groups = storedAccountGroups(store);
  for (const { id, name, accounts } of groups) {
    if (ids.has(id)) throw Error("Duplicate workspace");
    ids.add(id);
    if (id === "Personal") {
      if (name !== "Personal") throw Error("Invalid Personal workspace");
    } else {
      const key = workspaceNameKey(name);
      if (names.has(key)) throw Error("Duplicate workspace name");
      names.add(key);
      if (accounts.some((w) => !customId.safeParse(w.ledger.accountId).success))
        throw Error("Invalid workspace account");
    }
  }
  if (!ids.has("Personal")) throw Error("Missing Personal workspace");
  return groups;
}
export function serializeStore(store: Store) {
  return JSON.stringify(store, (_, v) => (typeof v === "bigint" ? v + "n" : v));
}
export function save(store: Store) {
  privateStorage.setItem(ledgerKey, serializeStore(store));
}
export function load(onFirstVisit?: () => void): Store {
  const raw = privateStorage.getItem(ledgerKey);
  if (!raw) {
    onFirstVisit?.();
    return initial();
  }
  return parseStore(raw);
}
export function parseStore(raw: string): Store {
  const s = stored.parse(
    JSON.parse(raw, (key, v) =>
      [
        "reserve",
        "price",
        "early",
        "cap",
        "opening",
        "amount",
        "closing",
        "settlement",
      ].includes(key) &&
      typeof v === "string" &&
      /^-?\d{1,32}n$/.test(v)
        ? BigInt(v.slice(0, -1))
        : v,
    ),
  );
  const groups = validateWorkspaceGroups(s);
  const personal = groups.flatMap(({ accounts }) => accounts);
  const ids = new Set(personal.map((w) => w.ledger.accountId ?? "primary"));
  if (ids.size !== personal.length) throw Error("Duplicate account");
  for (const { accounts } of groups) repairAccounts(accounts);
  validateDecisions(s, personal);
  return s;
}

// A transfer requires two legs within the same workspace. A matching ID in
// another workspace must never make an incomplete pair appear valid.
function repairAccounts(personal: Workspace[]) {
  const transfers = new Map<
    string,
    {
      account: string;
      currency: string;
      value: bigint | undefined;
      tx: Transaction;
    }[]
  >();
  for (const w of personal) {
    for (const tool of workspace("Personal").tools) {
      if (!w.tools.some((t) => t.id === tool.id))
        w.tools.push({ ...tool, seen: w.ledger.revision });
    }
    for (const tx of w.ledger.transactions) {
      if (!tx.transferId) continue;
      const legs = transfers.get(tx.transferId) ?? [];
      legs.push({
        account: w.ledger.accountId ?? "primary",
        currency: w.ledger.accountCurrency,
        value:
          tx.currency === w.ledger.accountCurrency ? tx.amount : tx.settlement,
        tx,
      });
      transfers.set(tx.transferId, legs);
    }
  }
  for (const legs of transfers.values()) {
    if (
      legs.length !== 2 ||
      legs[0].account === legs[1].account ||
      !legs[0].value ||
      !legs[1].value ||
      legs[0].tx.status !== legs[1].tx.status ||
      legs[0].value > 0n === legs[1].value > 0n ||
      (legs[0].currency === legs[1].currency &&
        legs[0].value !== -legs[1].value)
    ) {
      // Keep both bank postings when only the relationship is damaged.
      for (const { tx } of legs) {
        delete tx.transferId;
        tx.transferCandidate = true;
      }
    }
  }
}

function validateDecisions(s: Store, personal: Workspace[]) {
  for (const w of [s.Studio, s.Household, ...personal]) {
    const key =
      w === s.Studio ? "Studio" : w === s.Household ? "Household" : "Personal";
    if (w.ledger.space !== key || !w.tools.some((t) => t.id === w.active))
      throw Error("Invalid saved workspace");
    const validBasket = (p: Scenario) =>
      key === "Personal" ||
      !p.basket?.some((item) => !item.date.startsWith("2027-03-"));
    const validVersion = (v: Version) => {
      const total = spaces[key].income;
      return (
        !!v.plan.personal === (key === "Personal") &&
        validBasket(v.plan) &&
        allowedFor(v.code, key === "Personal") &&
        (v.plan.cap ?? total) <= total &&
        v.plan.early <= (v.plan.cap ?? total) &&
        (!v.plan.early || v.plan.invoice > 11)
      );
    };
    for (const decision of w.tools) {
      const { plan, code } = decision;
      if (decision.restores)
        decision.restores = decision.restores.filter(validVersion);
      if (
        decision.approved &&
        (!validVersion(decision.approved) ||
          decision.approved.kind !== "approved" ||
          decision.approved.plan.personal?.planning?.fx)
      )
        delete decision.approved;

      if (
        !!plan.personal !== (key === "Personal") ||
        !validBasket(plan) ||
        !allowedFor(code, key === "Personal")
      )
        throw Error("Invalid decision workspace");
      const advance = plan.personal?.advance;
      if (advance) {
        const tx =
          plan.personal?.paymentId &&
          receipt(w.ledger.transactions, plan.personal.paymentId);
        if (
          !tx ||
          advance.amount > (clientLimit(plan, tx) ?? tx.amount) ||
          advance.date >= (plan.personal?.payOn ?? tx.date)
        )
          throw Error("Invalid saved advance");
      }
      const cap = plan.cap ?? spaces[key].income;
      if (
        cap > spaces[key].income ||
        plan.early > cap ||
        (plan.early && plan.invoice <= 11)
      )
        throw Error("Invalid saved payment");
    }
  }
}
