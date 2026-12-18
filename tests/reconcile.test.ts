import { readFileSync } from "node:fs";
import { parseCsv, previewCsv, suggestMapping } from "../src/lib/csv";
import { afterEach, expect, test, vi } from "vitest";
import { accounts, selectAccount } from "../src/lib/accounts";
import { forecast } from "../src/lib/forecast";
import {
  createTransfer,
  markReconciled,
  matchTransfer,
  reconcile,
  settleTransfer,
  statementCurrent,
  transferCandidates,
  unlinkTransfer,
  type TransferInput,
} from "../src/lib/reconcile";
import { subscriptions } from "../src/lib/recurring";
import { original } from "../src/lib/scenarios";
import {
  initial,
  load,
  save,
  updateLedger,
  workspace,
  type Store,
} from "../src/lib/tools";
import { receipt, type Transaction } from "../src/lib/transactions";

const debit: Transaction = {
  id: "debit",
  label: "Withdrawal",
  date: "2028-02-28",
  amount: -5000n,
  kind: "expense",
  currency: "USD",
  status: "settled",
  source: "Bank statement",
};
const credit: Transaction = {
  ...debit,
  id: "credit",
  label: "Deposit",
  date: "2028-03-02",
  amount: 5000n,
  kind: "income",
};
const foreign: Transaction = {
  ...debit,
  id: "foreign",
  label: "Ticket",
  currency: "KWD",
  amount: -1001n,
  rate: "3.25",
};
const closingDate = "2028-03-31";
const transfer: TransferInput = {
  to: "savings",
  sent: 5000n,
  debitDate: debit.date,
  creditDate: credit.date,
  status: "planned",
};

function pair(
  active: Transaction[] = [],
  other: Transaction[] = [],
  currency = "USD",
): Store {
  const store = initial();
  const savings = workspace("Personal");
  savings.ledger = {
    ...savings.ledger,
    accountId: "savings",
    accountName: "Savings",
    accountCurrency: currency,
    transactions: other,
  };
  return {
    ...store,
    current: "Personal",
    Personal: updateLedger(store.Personal, { transactions: active }),
    otherAccounts: [savings],
  };
}

test("the statement includes opening and settled rows through its date, with a signed difference", () => {
  const future = {
    ...foreign,
    id: "later",
    date: "2028-04-01",
    rate: undefined,
  };
  const planned = {
    ...foreign,
    id: "planned",
    status: "planned" as const,
    rate: undefined,
  };
  const w = updateLedger(workspace("Personal"), {
    opening: -300n,
    transactions: [credit, planned, future, foreign],
  });
  expect(reconcile(w.ledger, credit.date, 4376n)).toMatchObject({
    balance: 4375n,
    count: 2,
    delta: 1n,
    blocked: null,
    exact: false,
  });
  expect(reconcile(w.ledger, debit.date, -626n).delta).toBe(-1n);
  expect(reconcile(w.ledger, "2028-02-27", -300n).exact).toBe(true);
  expect(markReconciled(w, credit.date, 4376n)).toBeNull();
  expect(markReconciled(w, "2028-02-30", -625n)).toBeNull();
  expect(reconcile(w.ledger, future.date, 4375n)).toMatchObject({
    blocked: future,
    balance: null,
    delta: null,
    exact: false,
  });
  expect(markReconciled(w, future.date, 4375n)).toBeNull();

  const marked = markReconciled(w, credit.date, 4375n)!;
  expect(marked.ledger.transactions.map((tx) => tx.settlement)).toEqual([
    undefined,
    undefined,
    undefined,
    -325n,
  ]);
  expect(w.ledger.transactions[3].settlement).toBeUndefined();
  const statement = marked.ledger.statements![0];
  expect(statementCurrent(marked.ledger, statement)).toBe(true);
  const revised = marked.ledger.transactions.map((t) => ({ ...t, rate: "4" }));
  expect(
    statementCurrent({ ...marked.ledger, transactions: revised }, statement),
  ).toBe(true);
});

test("statement history detects replacements and offsetting edits, ignores ordering and unrelated rows", () => {
  const w = pair([debit, credit]).Personal;
  const current = markReconciled(w, closingDate, 0n)!;
  const marked = markReconciled(current, debit.date, -5000n)!;
  const { ledger } = marked;
  const [march, feb] = ledger.statements!;
  expect([march.date, feb.date]).toEqual([closingDate, debit.date]);
  const rechecked = markReconciled(marked, closingDate, 0n)!;
  expect(rechecked.ledger.statements).toEqual(ledger.statements);
  expect(
    statementCurrent(
      { ...ledger, transactions: [credit, debit], reserve: 40n },
      march,
    ),
  ).toBe(true);
  expect(statementCurrent({ ...ledger, opening: 1n }, march)).toBe(false);
  const replaced = {
    ...ledger,
    transactions: [debit, { ...credit, id: "new" }],
  };
  expect(statementCurrent(replaced, march)).toBe(false);
  expect(statementCurrent(replaced, feb)).toBe(true);
  const changed = {
    ...ledger,
    transactions: [
      { ...credit, amount: 5001n },
      { ...debit, amount: -5001n },
    ],
  };
  expect(reconcile(changed, closingDate, 0n).exact).toBe(true);
  expect(statementCurrent(changed, march)).toBe(false);
});

test("each planned transfer affects only its own account and date, then both legs settle once", () => {
  const before = pair();
  const moved = createTransfer(before, transfer)!;
  const [from, to] = accounts(moved);
  const [sent] = from.ledger.transactions;
  const [received] = to.ledger.transactions;
  expect(sent).toMatchObject({
    amount: -5000n,
    date: debit.date,
    currency: "USD",
    status: "planned",
  });
  expect(received).toMatchObject({
    amount: 5000n,
    date: credit.date,
    currency: "USD",
    transferId: sent.transferId,
  });
  expect(sent.id).not.toBe(received.id);
  expect(receipt(to.ledger.transactions)).toBeUndefined();
  expect(reconcile(from.ledger, closingDate, 0n).exact).toBe(true);
  const projection = forecast(to.ledger, original(to.ledger));
  expect(projection).toMatchObject({ final: 5000n });
  expect(accounts(before).map((w) => w.ledger.transactions)).toEqual([[], []]);
  expect(from.ledger.revision).toBe(before.Personal.ledger.revision + 1);
  expect(to.ledger.revision).toBe(before.otherAccounts![0].ledger.revision + 1);

  const id = sent.transferId!;
  const settled = settleTransfer(selectAccount(moved, "savings"), id)!;
  const [savings, main] = accounts(settled);
  expect(reconcile(main.ledger, debit.date, -5000n).exact).toBe(true);
  expect(reconcile(savings.ledger, "2028-03-01", 0n).exact).toBe(true);
  expect(reconcile(savings.ledger, credit.date, 5000n).exact).toBe(true);
  expect(settleTransfer(settled, id)).toBeNull();
  expect(sent.status).toBe("planned");
  const next = createTransfer(settled, { ...transfer, to: "primary" })!;
  expect(next.Personal.ledger.transactions[1].transferId).not.toBe(id);
});

test("settling a planned pair invalidates only statements covering its postings", () => {
  const moved = createTransfer(pair(), transfer)!;
  const [from, to] = accounts(moved);
  const id = from.ledger.transactions[0].transferId!;
  const active = markReconciled(from, debit.date, 0n)!;
  const savings = markReconciled(to, debit.date, 0n)!;
  const sent = active.ledger.statements![0];
  const pending = savings.ledger.statements![0];
  const settled = settleTransfer(
    { ...moved, Personal: active, otherAccounts: [savings] },
    id,
  )!;
  expect(statementCurrent(settled.Personal.ledger, sent)).toBe(false);
  expect(statementCurrent(settled.otherAccounts![0].ledger, pending)).toBe(
    true,
  );

  const reviewed = markReconciled(settled.Personal, debit.date, -5000n)!;
  expect(reviewed.ledger.statements).toHaveLength(1);
  const unlinked = unlinkTransfer({ ...settled, Personal: reviewed }, id)!;
  expect(
    statementCurrent(unlinked.Personal.ledger, reviewed.ledger.statements![0]),
  ).toBe(true);
});

test("cross-currency transfers keep explicit native amounts, without inferring a quote", () => {
  const store = pair([], [], "JPY");
  expect(createTransfer(store, transfer)).toBeNull();
  const moved = createTransfer(store, {
    ...transfer,
    received: 7351n,
    status: "settled",
  })!;
  const [from, to] = accounts(moved);
  expect(from.ledger.transactions[0]).toMatchObject({
    currency: "USD",
    amount: -5000n,
  });
  expect(to.ledger.transactions[0]).toMatchObject({
    currency: "JPY",
    amount: 7351n,
  });
  expect(reconcile(to.ledger, closingDate, 7351n).exact).toBe(true);
});

test("invalid transfers and full destination accounts never produce a single posting", () => {
  const store = pair();
  for (const patch of [
    { to: "primary" },
    { to: "nonexistent" },
    { sent: 0n },
    { sent: -1n },
    { sent: 10n ** 18n },
    { received: 4999n },
    { received: 0n },
    { received: -1n },
    { creditDate: "2028-02-27" },
    { creditDate: "2028-02-30" },
    { debitDate: "invalid" },
  ])
    expect(createTransfer(store, { ...transfer, ...patch })).toBeNull();
  const full = pair(
    [],
    Array.from({ length: 500 }, (_, i) => ({ ...credit, id: String(i) })),
  );
  expect(createTransfer(full, transfer)).toBeNull();
  expect(full.Personal.ledger.transactions).toEqual([]);
  expect(createTransfer({ ...store, current: "Studio" }, transfer)).toBeNull();
});

test("suggest near settled pairs, confirm explicitly, and unlink without losing source rows", () => {
  const bill = { ...debit, kind: "subscription" as const };
  const later = { ...credit, id: "later", date: "2028-03-03" };
  const store = pair([bill], [later, credit]);
  expect(transferCandidates(store)).toEqual([
    { row: bill, other: store.otherAccounts![0], peer: credit },
  ]);
  const matched = matchTransfer(store, "debit", "savings", "credit")!;
  const [from, to] = accounts(matched);
  const id = from.ledger.transactions[0].transferId!;
  expect(id).toBeTruthy();
  expect(from.ledger.transactions).toEqual([{ ...bill, transferId: id }]);
  expect(to.ledger.transactions).toEqual([
    later,
    { ...credit, transferId: id },
  ]);
  expect(
    subscriptions(from.ledger.transactions, closingDate).suggestions,
  ).toEqual([]);
  expect(transferCandidates(matched)).toEqual([]);
  expect(matchTransfer(matched, "debit", "savings", "later")).toBeNull();
  expect(unlinkTransfer(matched, "missing")).toBeNull();
  expect(unlinkTransfer({ ...matched, otherAccounts: [] }, id)).toBeNull();

  const unlinked = unlinkTransfer(matched, id)!;
  expect(unlinked.Personal.ledger.transactions).toEqual([
    { ...bill, transferCandidate: true },
  ]);
  expect(unlinked.otherAccounts![0].ledger.transactions).toEqual([
    later,
    { ...credit, transferCandidate: true },
  ]);
  expect(transferCandidates(unlinked)).toHaveLength(1);
  expect(transferCandidates(store)).toHaveLength(1);
});

test("matching uses actual settlement and refuses missing, speculative or incompatible legs", () => {
  const match = (store: Store) =>
    matchTransfer(store, "debit", "savings", "credit");
  expect(match(pair([debit]))).toBeNull();
  for (const patch of [
    { status: "planned" },
    { amount: 4999n },
    { amount: -5000n, kind: "expense" },
    { transferId: "other" },
    { currency: "EUR", rate: "1" },
    { currency: "EUR", settlement: 0n },
  ] as Partial<Transaction>[]) {
    const store = pair([debit], [{ ...credit, ...patch }]);
    expect(match(store)).toBeNull();
    expect(transferCandidates(store)).toEqual([]);
  }
  expect(
    matchTransfer(pair([debit, credit]), "debit", "primary", "credit"),
  ).toBeNull();
  const fixed = pair(
    [debit],
    [{ ...credit, currency: "EUR", amount: 4512n, settlement: 5000n }],
  );
  expect(transferCandidates(fixed)).toHaveLength(1);
  expect(match(fixed)).not.toBeNull();
  const yen = { ...credit, currency: "JPY", amount: 7349n };
  const cross = pair([debit], [yen], "JPY");
  expect(transferCandidates(cross)).toEqual([]);
  expect(match(cross)).not.toBeNull();
  expect(
    transferCandidates(
      pair(
        [{ ...debit, transferCandidate: true }],
        [{ ...yen, transferCandidate: true }],
        "JPY",
      ),
    ),
  ).toHaveLength(1);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("account switches and storage preserve statements, frozen settlements and paired IDs", () => {
  const memory = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
  });
  const moved = createTransfer(pair([foreign]), {
    ...transfer,
    status: "settled",
  })!;
  const reconciled = markReconciled(moved.Personal, closingDate, -5325n)!;
  save(selectAccount({ ...moved, Personal: reconciled }, "savings"));
  const restored = load();
  const [savings, main] = accounts(restored);
  expect(main.ledger.transactions[0].settlement).toBe(-325n);
  expect(main.ledger.statements![0].closing).toBe(-5325n);
  expect(statementCurrent(main.ledger, main.ledger.statements![0])).toBe(true);
  expect(
    unlinkTransfer(restored, savings.ledger.transactions[0].transferId!),
  ).not.toBeNull();
});

test("an orphaned transfer after a partial restore remains an editable, unmatched bank entry", () => {
  const memory = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k),
    setItem: (k: string, v: string) => memory.set(k, v),
  });
  const store = createTransfer(pair(), transfer)!;
  save({ ...store, otherAccounts: [] });
  const restored = load();
  expect(restored.Personal.ledger.transactions[0]).toMatchObject({
    amount: -5000n,
    transferCandidate: true,
  });
  expect(restored.Personal.ledger.transactions[0].transferId).toBeUndefined();
  const peer = store.otherAccounts![0].ledger.transactions[0];
  peer.amount = 12345n;
  save(store);
  const damaged = accounts(load());
  expect(damaged.every((a) => !a.ledger.transactions[0].transferId)).toBe(true);
  expect(damaged[1].ledger.transactions[0].amount).toBe(12345n);
});

test("the sample bank exports reconcile independently before the rail pass has a quote", () => {
  function read(currency: string, file: string) {
    const csv = parseCsv(readFileSync("public/" + file, "utf8"), file);
    const mapping = {
      ...suggestMapping(csv.headers, currency),
      includeTransfers: true,
    };
    const preview = previewCsv(csv, mapping, []);
    return preview.rows.map((row) => ({
      id: "row-" + row.line,
      ...row.transaction!,
    }));
  }
  const store = pair(
    read("USD", "example-checking-usd.csv"),
    read("EUR", "example-travel-eur.csv"),
    "EUR",
  );
  const matches = transferCandidates(store);
  expect(matches).toHaveLength(1);
  const [match] = matches;
  const linked = matchTransfer(store, match.row.id, "savings", match.peer.id)!;
  const [usd, eur] = accounts(linked);
  expect(reconcile(usd.ledger, "2025-03-31", 59325n).exact).toBe(true);
  expect(reconcile(eur.ledger, "2025-03-31", 35000n).exact).toBe(true);
  expect(forecast(usd.ledger, original(usd.ledger)).blocked?.label).toBe(
    "Rail pass",
  );
});
