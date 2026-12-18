import { accountId, accountName, accounts, replaceAccounts } from "./accounts";
import type { Ledger } from "./ledger";
import { updateLedger, type Store, type Workspace } from "./tools";
import {
  dateSchema,
  dayNumber,
  settledValue,
  transactionsSchema,
  type Transaction,
} from "./transactions";

type Statement = NonNullable<Ledger["statements"]>[number];

// Keep a small change detector per statement instead of copying the whole
// ledger into storage for each month. FNV-1a is used only for change detection.
function fingerprint(value: string) {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(value)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(16);
}

export function reconcile(ledger: Ledger, date: string, closing: bigint) {
  const valid =
    ledger.space === "Personal" && dateSchema.safeParse(date).success;
  const rows = ledger.transactions.filter(
    (row) => valid && row.status === "settled" && row.date <= date,
  );
  let total = ledger.opening;
  let blocked: Transaction | null = null;
  const postings: string[] = [];
  for (const row of rows) {
    const value = settledValue(row, ledger.accountCurrency);
    if (value === null) {
      blocked = row;
      break;
    }
    total += value;
    // Reordering rows or linking a transfer doesn't change a bank posting.
    // Replacing a row or changing offsetting amounts does, even at equal net.
    postings.push(
      JSON.stringify([
        row.id,
        row.date,
        row.label,
        row.source,
        row.currency,
        row.amount.toString(),
        value.toString(),
      ]),
    );
  }
  const balance = valid && !blocked ? total : null;
  const signature =
    balance === null
      ? ""
      : fingerprint(
          JSON.stringify([
            ledger.accountId ?? "primary",
            ledger.accountCurrency,
            ledger.opening.toString(),
            date,
            postings.sort(),
          ]),
        );
  const delta = balance === null ? null : closing - balance;
  return {
    balance,
    delta,
    blocked,
    count: rows.length,
    signature,
    exact: delta === 0n,
  };
}

export function statementCurrent(ledger: Ledger, statement: Statement) {
  const result = reconcile(ledger, statement.date, statement.closing);
  return result.exact && result.signature === statement.signature;
}

export function markReconciled(
  w: Workspace,
  date: string,
  closing: bigint,
): Workspace | null {
  const { exact, signature } = reconcile(w.ledger, date, closing);
  if (!exact) return null;
  const statements = [
    ...(w.ledger.statements ?? []).filter((s) => s.date !== date),
    { date, closing, signature },
  ].sort((a, b) => b.date.localeCompare(a.date));
  // Lock only the conversions covered by this exact reconciliation. Future
  // quotes can't change how much money actually cleared on this statement.
  const currency = w.ledger.accountCurrency;
  const transactions = w.ledger.transactions.map((row) =>
    row.status === "settled" &&
    row.date <= date &&
    row.currency !== currency &&
    row.settlement === undefined
      ? { ...row, settlement: settledValue(row, currency)! }
      : row,
  );
  const next = transactions.some((tx, i) => tx !== w.ledger.transactions[i])
    ? updateLedger(w, { transactions })
    : w;
  return { ...next, ledger: { ...next.ledger, statements } };
}

type Leg = { account: Workspace; row: Transaction };

// Both amounts are in their respective account units. Never infer a currency
// conversion from the nominal amounts or from a reference rate.
function transferAmount({ account, row }: Leg) {
  return row.currency === account.ledger.accountCurrency
    ? row.amount
    : row.settlement;
}

function compatible(a: Leg, b: Leg) {
  const first = transferAmount(a);
  const second = transferAmount(b);
  return (
    a.row.status === b.row.status &&
    first !== undefined &&
    second !== undefined &&
    first * second < 0n &&
    (a.account.ledger.accountCurrency !== b.account.ledger.accountCurrency ||
      first === -second)
  );
}

function commitPair(store: Store, first: Leg, second: Leg, append = false) {
  if (
    store.current !== "Personal" ||
    first.account !== store.Personal ||
    accountId(first.account) === accountId(second.account) ||
    !compatible(first, second)
  )
    return null;
  const updates: Workspace[] = [];
  for (const { account, row } of [first, second]) {
    if (account.ledger.space !== "Personal") return null;
    const rows = account.ledger.transactions;
    const transactions = append
      ? [...rows, row]
      : rows.map((tx) => (tx.id === row.id ? row : tx));
    if (!transactionsSchema.safeParse(transactions).success) return null;
    updates.push(updateLedger(account, { transactions }));
  }
  return replaceAccounts(store, updates);
}

export type TransferInput = {
  to: string;
  sent: bigint;
  received?: bigint;
  debitDate: string;
  creditDate: string;
  status: Transaction["status"];
};

export function createTransfer(
  store: Store,
  input: TransferInput,
): Store | null {
  const from = store.Personal;
  const to = accounts(store).find((w) => accountId(w) === input.to);
  if (!to || input.sent <= 0n || input.creditDate < input.debitDate)
    return null;
  const same = from.ledger.accountCurrency === to.ledger.accountCurrency;
  const received = input.received ?? (same ? input.sent : undefined);
  if (!received || received <= 0n) return null;

  const transferId = crypto.randomUUID();
  const common = {
    transferId,
    transferCandidate: true,
    source: "Account transfer",
    status: input.status,
  };
  return commitPair(
    store,
    {
      account: from,
      row: {
        ...common,
        id: transferId + "-out",
        date: input.debitDate,
        label: "Transfer to " + accountName(to),
        currency: from.ledger.accountCurrency,
        kind: "expense",
        amount: -input.sent,
      },
    },
    {
      account: to,
      row: {
        ...common,
        id: transferId + "-in",
        date: input.creditDate,
        label: "Transfer from " + accountName(from),
        currency: to.ledger.accountCurrency,
        kind: "income",
        amount: received,
      },
    },
    true,
  );
}

function eligible(row: Transaction) {
  return !row.transferId && row.status === "settled";
}

export function transferCandidates(
  store: Store,
  limit = Number.POSITIVE_INFINITY,
) {
  const matches: { row: Transaction; other: Workspace; peer: Transaction }[] =
    [];
  if (store.current !== "Personal") return matches;
  const active = store.Personal;
  const rows = active.ledger.transactions
    .filter(eligible)
    .map((row) => ({ account: active, row, day: dayNumber(row.date) }));
  for (const other of accounts(store)) {
    if (accountId(other) === accountId(active)) continue;
    for (const peer of other.ledger.transactions) {
      if (!eligible(peer)) continue;
      const day = dayNumber(peer.date);
      for (const leg of rows) {
        const row = leg.row;
        if (
          Math.abs(leg.day - day) <= 3 &&
          (active.ledger.accountCurrency === other.ledger.accountCurrency ||
            (row.transferCandidate && peer.transferCandidate)) &&
          compatible(leg, { account: other, row: peer })
        )
          matches.push({ row, other, peer });
        if (matches.length >= limit) return matches;
      }
    }
  }
  return matches;
}

export function matchTransfer(
  store: Store,
  activeRowId: string,
  otherAccountId: string,
  otherRowId: string,
): Store | null {
  const account = store.Personal;
  const other = accounts(store).find((w) => accountId(w) === otherAccountId);
  const row = account.ledger.transactions.find((tx) => tx.id === activeRowId);
  const peer = other?.ledger.transactions.find((tx) => tx.id === otherRowId);
  if (!other || !row || !peer || !eligible(row) || !eligible(peer)) return null;
  const transferId = crypto.randomUUID();
  return commitPair(
    store,
    { account, row: { ...row, transferId } },
    { account: other, row: { ...peer, transferId } },
  );
}

function editTransfer(
  store: Store,
  transferId: string,
  action: "unlink" | "settle",
) {
  if (!transferId) return null;
  const legs: Leg[] = [];
  for (const account of accounts(store)) {
    for (const tx of account.ledger.transactions) {
      if (tx.transferId !== transferId) continue;
      const row = { ...tx };
      if (action === "unlink") {
        delete row.transferId;
        row.transferCandidate = true;
      } else {
        if (row.status !== "planned") return null;
        row.status = "settled";
      }
      legs.push({ account, row });
    }
  }
  if (legs.length !== 2) return null;
  return commitPair(store, legs[0], legs[1]);
}

export function settleTransfer(store: Store, transferId: string): Store | null {
  return editTransfer(store, transferId, "settle");
}

export function unlinkTransfer(store: Store, transferId: string): Store | null {
  return editTransfer(store, transferId, "unlink");
}
