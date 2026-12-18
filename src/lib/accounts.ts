import { isCurrency } from "./currencies";
import { workspace, type Store, type Workspace } from "./tools";

// The active account stays at Personal, including in existing v1 saves.
export const accountId = (w: Workspace) => w.ledger.accountId ?? "primary";
export const accountName = (w: Workspace) =>
  w.ledger.accountName ?? "Main account";
export const accounts = (store: Store) => [
  store.Personal,
  ...(store.otherAccounts ?? []),
];

export function replaceAccounts(store: Store, updates: Workspace[]): Store {
  const changed = new Map(updates.map((w) => [accountId(w), w]));
  const replace = (w: Workspace) => changed.get(accountId(w)) ?? w;
  return {
    ...store,
    Personal: replace(store.Personal),
    otherAccounts: store.otherAccounts?.map(replace),
  };
}

export function selectAccount(store: Store, id: string): Store {
  const list = accounts(store);
  const active = list.find((w) => accountId(w) === id);
  if (!active) return store;
  if (active === store.Personal) return { ...store, current: "Personal" };
  return {
    ...store,
    current: "Personal",
    Personal: active,
    otherAccounts: list.filter((w) => w !== active),
  };
}

function validName(store: Store, name: string, except?: Workspace) {
  return (
    name.length > 0 &&
    name.length <= 42 &&
    !accounts(store).some(
      (w) =>
        w !== except && accountName(w).toLowerCase() === name.toLowerCase(),
    )
  );
}

export function renameAccount(store: Store, name: string): Store | null {
  const w = store.Personal;
  if (!validName(store, name.trim(), w)) return null;
  return {
    ...store,
    Personal: { ...w, ledger: { ...w.ledger, accountName: name.trim() } },
  };
}

export function addAccount(
  store: Store,
  account: { name: string; currency: string; opening: bigint; reserve: bigint },
): Store | null {
  const { name, currency, opening, reserve } = account;
  const bound = 10n ** 18n;
  if (
    accounts(store).length >= 8 ||
    !validName(store, name.trim()) ||
    !isCurrency(currency) ||
    opening <= -bound ||
    opening >= bound ||
    reserve < 0n ||
    reserve >= bound
  )
    return null;
  const next = workspace("Personal");
  next.ledger = {
    ...next.ledger,
    accountId: crypto.randomUUID(),
    accountName: name.trim(),
    accountCurrency: currency,
    opening,
    reserve,
  };
  return {
    ...store,
    current: "Personal",
    Personal: next,
    otherAccounts: accounts(store),
  };
}

export function resetAccount(w: Workspace): Workspace {
  if (w.ledger.transactions.some((tx) => tx.transferId)) return w;
  const next = workspace("Personal");
  next.ledger = {
    ...next.ledger,
    accountId: w.ledger.accountId,
    accountName: w.ledger.accountName,
  };
  return next;
}
