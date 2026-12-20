import {
  duplicate,
  parseStore,
  serializeStore,
  storedAccountGroups,
  workspace,
  type Store,
} from "./tools";
import { parseTemplate, templateText, type Template } from "./history";
import { original } from "./scenarios";
import { forecast } from "./forecast";
import { dateLabel } from "./transactions";
import { formatAmount } from "./currencies";

export const maxBackupBytes = 8 * 1024 * 1024;
export function backupText(store: Store) {
  return (
    '{"format":"what-if","version":1,"store":' + serializeStore(store) + "}"
  );
}
// Old browser sessions are repaired when practical. An explicit file restore
// instead rejects any import that would silently drop or rewrite supplied data.
function preserved(source: unknown, parsed: unknown): boolean {
  if (source === parsed) return true;
  if (
    !source ||
    !parsed ||
    typeof source !== "object" ||
    typeof parsed !== "object" ||
    Array.isArray(source) !== Array.isArray(parsed)
  )
    return false;
  return Object.entries(source).every(
    ([k, v]) =>
      Object.hasOwn(parsed, k) &&
      preserved(v, (parsed as Record<string, unknown>)[k]),
  );
}
export function readBackup(raw: string) {
  if (raw.length > maxBackupBytes) return null;
  try {
    const data = JSON.parse(raw);
    if (
      data?.format !== "what-if" ||
      data.version !== 1 ||
      !data.store?.Personal
    )
      return null;
    const store = parseStore(JSON.stringify(data.store));
    if (!preserved(data.store, JSON.parse(serializeStore(store)))) return null;
    const groups = storedAccountGroups(store);
    if (groups.some(({ accounts }) => accounts.length > 8)) return null;
    const list = groups.flatMap(({ accounts }) => accounts);
    for (const w of list) w.ledger.autoRates = false;
    for (const w of [store.Studio, store.Household, ...list]) {
      if (
        new Set(w.tools.map((t) => t.id)).size !== w.tools.length ||
        w.tools.some((t) => !t.id || !t.name.trim()) ||
        w.counter >= Number.MAX_SAFE_INTEGER
      )
        return null;
      if (
        w.tools.some(
          (t) =>
            t.id.startsWith("copy-") && !(Number(t.id.slice(5)) <= w.counter),
        )
      )
        return null;
      for (const t of w.tools) forecast(w.ledger, t.plan);
    }
    return store;
  } catch {
    return null;
  }
}

export function startFromTemplate(
  store: Store,
  template: Template,
): Store | null {
  const current = store.current;
  const personal = current === "Personal";
  if (template.personal !== personal) return null;
  const raw = templateText(template.code, personal, template.focus);
  const layout = raw && parseTemplate(raw, personal);
  if (!layout) return null;
  const w = store[current];
  const plan = original(w.ledger);
  if (plan.personal && layout.focus)
    plan.personal.planning = { focus: layout.focus };
  const decision = {
    ...workspace(current).tools[0],
    question: template.name,
    code: layout.code,
    plan,
    seen: w.ledger.revision,
  };
  return { ...store, [current]: duplicate(w, decision, template.name) };
}

// A copyable summary never carries the question, names, sources or notes.
export function shareSummary(store: Store, amounts = false) {
  const w = store[store.current];
  const t = w.tools.find((d) => d.id === w.active)!;
  const f = forecast(w.ledger, t.plan);
  if (f.blocked)
    return "Forecast unavailable until an exchange rate is provided.";
  const date = (day: number) =>
    store.current === "Personal"
      ? dateLabel(day, true)
      : "March " + day + ", 2027";
  const text = f.breach
    ? "Below reserve on " + date(f.breach.day) + "."
    : "Reserve maintained through " +
      date(store.current === "Personal" ? f.series.at(-1)!.day : 31) +
      ".";
  const fmt = (value: bigint) => formatAmount(value, w.ledger.accountCurrency);
  return amounts
    ? text +
        " Closing balance " +
        fmt(f.final) +
        ". Lowest balance " +
        fmt(f.lowest.balance) +
        "."
    : text;
}
