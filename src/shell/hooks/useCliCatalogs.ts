// What each local CLI reported at its last check in this browser. The picker
// shows it while it checks again, and every model label uses the same names.
// Only model IDs, names and connection labels are kept. No credentials.
import { useSyncExternalStore } from "react";
import {
  cliIds,
  validModel,
  type CliId,
  type CliStatus,
  type ModelInfo,
  type ProviderState,
} from "@/lib/providers";
import {
  activeModelLabel,
  cleanText,
  sanitizeCatalog,
} from "@/lib/model-catalog";

export type KnownClis = Partial<Record<CliId, CliStatus>>;
const storageKey = "what-if.cli-models.v1";
const none: KnownClis = {};
let known: KnownClis | undefined;
const listeners = new Set<() => void>();

// Web storage is untrusted. Keep only what a fresh status check would send.
function clean(value: unknown): CliStatus | undefined {
  if (!value || typeof value !== "object") return undefined;
  const entry = value as Partial<Record<keyof CliStatus, unknown>>;
  if (typeof entry.connected !== "boolean") return undefined;
  const models = Array.isArray(entry.models)
    ? entry.models
        .filter((m): m is string => typeof m === "string" && validModel(m))
        .slice(0, 1000)
    : [];
  const catalog = sanitizeCatalog(entry.catalog);
  const connections = Array.isArray(entry.connections)
    ? entry.connections.flatMap((c) => {
        const label = cleanText(c?.label, 60);
        return typeof c?.value === "string" && validModel(c.value) && label
          ? [{ value: c.value, label }]
          : [];
      })
    : [];
  return {
    installed: true,
    connected: entry.connected,
    models: entry.connected ? models : [],
    ...(entry.connected && catalog.length ? { catalog } : {}),
    ...(entry.connected && connections.length ? { connections } : {}),
  };
}

function read(): KnownClis {
  if (known) return known;
  known = {};
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    for (const id of cliIds) {
      const entry = clean(saved?.[id]);
      if (entry) known[id] = entry;
    }
  } catch {
    /* A damaged record is replaced by the next check. */
  }
  return known;
}

/** Records a completed status check. */
export function rememberCli(id: CliId, status: CliStatus) {
  const entry = clean(status);
  if (!entry) return;
  known = { ...read(), [id]: entry };
  try {
    localStorage.setItem(storageKey, JSON.stringify(known));
  } catch {
    /* The list still works for this session. */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useKnownClis() {
  return useSyncExternalStore(subscribe, read, () => none);
}

/** Each connected CLI's last reported list, for labels. */
export function knownCatalogs(clis: KnownClis) {
  const catalogs: Partial<Record<CliId, ModelInfo[]>> = {};
  for (const id of cliIds) {
    const status = clis[id];
    if (status?.connected && status.catalog) catalogs[id] = status.catalog;
  }
  return catalogs;
}

/** The active model's name, matching the picker. */
export function useActiveModelLabel(state: ProviderState) {
  return activeModelLabel(state, knownCatalogs(useKnownClis()));
}
