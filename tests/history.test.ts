import { describe, expect, test } from "vitest";
import {
  initial,
  duplicate,
  updateLedger,
  ask,
  parseStore,
  serializeStore,
  workspace,
} from "../src/lib/tools";
import {
  adopt,
  adoptionBlock,
  checkpoint,
  readTemplate,
  restorePoint,
  reviewPoint,
  templateText,
  trackEdit,
  historyLimit,
} from "../src/lib/history";
import {
  backupText,
  readBackup,
  shareSummary,
  startFromTemplate,
} from "../src/lib/library";
import { layout, program } from "../src/lib/layout-language";
import { forecast } from "../src/lib/forecast";
import type { Transaction } from "../src/lib/transactions";

const tx: Transaction = {
  id: "personal-receipt",
  label: "Private client",
  source: "statement.csv",
  date: "2027-03-19",
  amount: 180000n,
  currency: "USD",
  kind: "invoice",
  status: "planned",
};
describe("Decision versions", () => {
  test("a copy keeps its parent identity across reload and adoption is reversible without editing the ledger", () => {
    const store = initial();
    const original = store.Studio.tools[0];
    const copy = duplicate(store.Studio, original, "Supplier terms");
    copy.tools.at(-1)!.plan.invoice = 19;
    const w = parseStore(serializeStore({ ...store, Studio: copy })).Studio;
    const approved = adopt(w, w.tools.at(-1)!)!;
    expect(approved.active).toBe(original.id);
    expect(approved.ledger).toBe(w.ledger);
    expect(approved.tools.at(-1)?.approved).toBeUndefined();
    expect(approved.tools[0].approved?.plan.invoice).toBe(19);
    expect(original.plan.invoice).toBe(5);
    const restored = restorePoint(
      approved,
      approved.tools[0],
      approved.tools[0].restores![1],
    )!;
    expect(restored.plan.invoice).toBe(5);
    expect(restored.approved?.plan.invoice).toBe(19);
    const changed = updateLedger(approved, { renewal: true });
    expect(reviewPoint(changed.ledger, restored.approved!)?.stale).toBe(true);
    expect(
      restorePoint(changed, changed.tools[0], restored.approved!)?.plan
        .baseRevision,
    ).toBe(1);
    expect(changed.ledger.renewal).toBe(true);
  });
  test("question commits save the actual answer. Repeated edits retain twenty versions and a separate approval", () => {
    let w = workspace("Studio");
    w = adopt(w, w.tools[0])!;
    const t = w.tools[0];
    const next = ask(
      t,
      "What if the client pays two weeks late?",
      layout("options"),
      w.ledger,
    )!;
    let tracked = trackEdit(w, t, next);
    expect(tracked.restores![0].kind).toBe("answer");
    for (let i = 0; i < 25; i++)
      tracked = checkpoint(w, tracked, "saved", "Option " + i);
    expect(tracked.restores).toHaveLength(historyLimit);
    expect(tracked.approved).toBe(t.approved);
    expect(tracked.restores![0].label).toBe("Option 24");
  });
  test("deleted receipts, changed amounts and removed renewals are dropped on restore. Historical records still load", () => {
    const w = updateLedger(workspace("Personal"), {
      transactions: [
        tx,
        { ...tx, id: "plan", kind: "subscription", amount: -1000n },
      ],
    });
    const t = w.tools[0];
    t.plan.personal = {
      paymentId: tx.id,
      payOn: "2027-04-02",
      advance: { date: "2027-03-02", amount: 7500n },
      skipped: ["plan"],
    };
    w.tools[0] = checkpoint(w, t, "saved", "With advance");
    const point = w.tools[0].restores![0];
    const revised = updateLedger(w, {
      transactions: [{ ...tx, amount: 150000n }],
    });
    const review = reviewPoint(revised.ledger, point)!;
    expect(review.pruned).toBe(true);
    expect(review.plan.personal?.advance).toBeUndefined();
    expect(review.plan.personal?.skipped).toEqual([]);
    const deleted = updateLedger(w, { transactions: [] });
    const reloaded = parseStore(
      serializeStore({ ...initial(), Personal: deleted }),
    ).Personal;
    expect(reloaded.tools[0].restores?.[0].plan.personal?.advance?.amount).toBe(
      7500n,
    );
    const restored = restorePoint(reloaded, reloaded.tools[0], point)!;
    expect(restored.plan.personal?.paymentId).toBeUndefined();
    expect(restored.plan.personal?.payOn).toBeUndefined();
    expect(() => forecast(reloaded.ledger, restored.plan)).not.toThrow();
  });
  test("FX stress, blocked rates and unreviewed changes prevent approval", () => {
    const w = workspace("Personal");
    const t = w.tools[0];
    t.plan.personal!.planning = {
      fx: { currency: "EUR", bps: 100, start: "2027-01-01", end: "2027-12-31" },
    };
    expect(adoptionBlock(w, t)).toMatch(/FX/);
    expect(adopt(w, t)).toBeNull();
    t.plan.personal = {};
    w.ledger.transactions = [{ ...tx, currency: "EUR" }];
    expect(adoptionBlock(w, t)).toMatch(/rates/);
    w.ledger.revision++;
    expect(adoptionBlock(w, t)).toMatch(/Review/);
  });
  test("new tools migrate once, corrupt history is isolated, balances and approved versions round-trip", () => {
    const s = initial();
    s.Personal.tools = s.Personal.tools.filter(
      (t) => !["spending", "planner"].includes(t.id),
    );
    s.Studio = adopt(s.Studio, s.Studio.tools[0])!;
    const raw = JSON.parse(serializeStore(s));
    raw.Studio.tools[0].restores.push({ code: "invalid" });
    const loaded = parseStore(JSON.stringify(raw));
    expect(loaded.Studio.tools[0].restores).toHaveLength(2);
    expect(loaded.Studio.tools[0].approved?.plan.price).toBe(180000n);
    expect(
      parseStore(serializeStore(loaded)).Personal.tools.map((t) => t.id),
    ).toEqual(
      initial()
        .Personal.tools.map((t) => t.id)
        .filter((id) => !["spending", "planner"].includes(id))
        .concat("spending", "planner"),
    );
  });
});

describe("Local sharing", () => {
  test("a portable template consists entirely of allowed block names", () => {
    const store = initial();
    store.current = "Personal";
    const t = store.Personal.tools[0];
    t.name = "Private client";
    t.lastPrompt = "Private amount $1598";
    t.plan.personal = { paymentId: tx.id, payOn: tx.date };
    t.code = program(["verdict", "change", "planner", "history", "chart"]);
    const raw = templateText(t.code, true)!;
    expect(JSON.parse(raw)).toEqual({
      scope: "personal",
      version: 1,
      controls: ["verdict", "planner", "history", "chart"],
    });
    const code = readTemplate(raw, true)!;
    expect(readTemplate(raw, false)).toBeNull();
    for (const key of [
      "__proto__",
      "change",
      "price",
      "Bad",
      "1234",
      "planner, history",
    ])
      expect(readTemplate(raw.replace("planner", key), true)).toBeNull();
    expect(
      readTemplate(raw.replace("{", '{ "notes": "hidden",'), true),
    ).toBeNull();
    const created = startFromTemplate(store, {
      name: "Budget view",
      code,
      personal: true,
    })!;
    expect(created.Personal.tools.at(-1)).toMatchObject({
      code,
      name: "Budget view",
      plan: { personal: {} },
      generated: false,
    });
    expect(created.Personal.tools.at(-1)?.origin).toBeUndefined();
    expect(
      created.Personal.tools.at(-1)?.plan.personal?.paymentId,
    ).toBeUndefined();
  });
  test("backups restore real amounts, allow no live refresh and reject invalid active plans", () => {
    const store = initial();
    store.Personal = updateLedger(store.Personal, {
      transactions: [tx],
      autoRates: true,
    });
    store.Personal.tools[0].notes = [
      { id: "why", text: "Call Friday", at: 10, revision: 1 },
    ];
    const raw = backupText(store);
    const next = readBackup(raw)!;
    expect(next.Personal.ledger.transactions[0]).toEqual(tx);
    expect(next.Personal.ledger.autoRates).toBe(false);
    expect(store.Personal.ledger.autoRates).toBe(true);
    expect(next.Personal.tools[0].notes).toEqual(store.Personal.tools[0].notes);
    expect(
      readBackup(raw.replaceAll("VerdictBanner", "Unexpected")),
    ).toBeNull();
    const invalid = JSON.parse(raw);
    invalid.store.Personal.tools[0].restores = [{ code: "unrecognized()" }];
    expect(readBackup(JSON.stringify(invalid))).toBeNull();
    expect(readBackup(serializeStore(store))).toBeNull();
    expect(readBackup("bad")).toBeNull();
  });
  test("shared text has only a verdict and date unless amounts are requested", () => {
    const store = initial();
    store.current = "Personal";
    store.Personal = updateLedger(store.Personal, { transactions: [tx] });
    expect(shareSummary(store)).not.toMatch(/Private|statement|1,800|180000/);
    expect(shareSummary(store, true)).toContain("$1,800");
  });
});

test("planner navigation does not create financial history and a repeated generation still records an answer", () => {
  const w = workspace("Personal");
  const t = w.tools.find((t) => t.id === "planner")!;
  const switched = trackEdit(w, t, {
    ...t,
    plan: { ...t.plan, personal: { planning: { focus: "debt" } } },
  });
  expect(switched.restores).toBeUndefined();
  const answered = {
    ...switched,
    generated: true,
    lastPrompt: "What if I repay my loan?",
  };
  expect(trackEdit(w, answered, answered, true).restores?.[0].kind).toBe(
    "answer",
  );
});
test("changing a ledger and restoring a saved plan preserve the current statement signature", () => {
  const w = workspace("Personal");
  w.ledger.statements = [
    { date: "2027-03-31", closing: 0n, signature: "bank-record" },
  ];
  const t = w.tools[0];
  const point = checkpoint(w, t, "saved", "First plan").restores![0];
  const after = updateLedger(w, {
    categoryRules: [{ merchant: "Cloud", category: "Software" }],
  });
  expect(after.ledger.revision).toBe(w.ledger.revision);
  const approved = adopt(after, t)!;
  const restored = restorePoint(approved, approved.tools[0], point);
  expect(restored!.seen).toBe(w.ledger.revision);
  expect(approved.ledger.statements).toEqual(w.ledger.statements);
  expect(approved.ledger.transactions).toBe(w.ledger.transactions);
});
