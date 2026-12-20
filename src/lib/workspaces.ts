import { isCurrency } from "./currencies";
import type { Space } from "./ledger";
import {
  storedAccountGroups,
  workspace,
  workspaceNameKey,
  type Store,
  type StoredWorkspace,
} from "./tools";

const personal = { id: "Personal", name: "Personal" };
const builtins: Space[] = ["Studio", "Household", "Personal"];

export const workspaceId = (store: Store) =>
  store.activeWorkspace?.id ?? store.current;
export const workspaceName = (store: Store) =>
  store.activeWorkspace?.name ?? store.current;
export const isCustomWorkspace = (store: Store) => !!store.activeWorkspace;
export const allWorkspaceAccounts = (store: Store) =>
  storedAccountGroups(store).flatMap(({ accounts }) => accounts);

export function workspaceOptions(store: Store) {
  const named = (store.otherWorkspaces ?? [])
    .filter(({ id }) => id !== personal.id)
    .map(({ id, name }) => ({ value: id, label: name }));
  if (store.activeWorkspace)
    named.push({
      value: store.activeWorkspace.id,
      label: store.activeWorkspace.name,
    });
  return [
    ...builtins.map((value) => ({ value, label: value })),
    ...named.sort((a, b) => a.label.localeCompare(b.label)),
  ];
}

export function workspaceNameError(store: Store, name: string, rename = false) {
  const clean = name.trim();
  if (!clean) return "Enter a workspace name.";
  if (clean.length > 42) return "Use 42 characters or fewer.";
  const key = workspaceNameKey(clean);
  const except = rename ? store.activeWorkspace?.id : undefined;
  if (
    workspaceOptions(store).some(
      ({ value, label }) => value !== except && workspaceNameKey(label) === key,
    )
  )
    return "A workspace with this name already exists.";
  return null;
}

// Swap references rather than copying ledgers. While viewing a sample, the
// destination of shortcuts like "Import CSV" is always the original Personal.
function activate(store: Store, next: StoredWorkspace, current: Space): Store {
  const { Personal, otherAccounts, templates } = store;
  const previous = {
    ...(store.activeWorkspace ?? personal),
    Personal,
    otherAccounts,
    templates,
  };
  return {
    ...store,
    current,
    activeWorkspace:
      next.id === personal.id ? undefined : { id: next.id, name: next.name },
    Personal: next.Personal,
    otherAccounts: next.otherAccounts,
    templates: next.templates,
    otherWorkspaces: [
      ...(store.otherWorkspaces ?? []).filter((entry) => entry.id !== next.id),
      previous,
    ],
  };
}

export function selectWorkspace(store: Store, id: string): Store {
  if (id === workspaceId(store)) return store;
  const builtin = builtins.find((space) => space === id);
  if (builtin && !store.activeWorkspace) return { ...store, current: builtin };
  const target = builtin ? personal.id : id;
  const next = store.otherWorkspaces?.find((entry) => entry.id === target);
  return next ? activate(store, next, builtin ?? "Personal") : store;
}

export function createWorkspace(
  store: Store,
  input: { name: string; currency: string; opening: bigint; reserve: bigint },
): Store | null {
  const { name, currency, opening, reserve } = input;
  const bound = 10n ** 18n;
  if (
    workspaceNameError(store, name) ||
    !isCurrency(currency) ||
    opening <= -bound ||
    opening >= bound ||
    reserve < 0n ||
    reserve >= bound
  )
    return null;
  const first = workspace("Personal");
  first.ledger = {
    ...first.ledger,
    accountId: crypto.randomUUID(),
    accountCurrency: currency,
    opening,
    reserve,
  };
  return activate(
    store,
    {
      id: crypto.randomUUID(),
      name: name.trim(),
      Personal: first,
    },
    "Personal",
  );
}

export function renameWorkspace(store: Store, name: string): Store | null {
  if (!store.activeWorkspace || workspaceNameError(store, name, true))
    return null;
  return {
    ...store,
    activeWorkspace: { ...store.activeWorkspace, name: name.trim() },
  };
}
