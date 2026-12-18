/* Adapted from apps/web/src/components/chat/{ProviderModelPicker,
   ModelPickerContent,ModelListRow}.tsx and components/ui/combobox.tsx
   @ 0cf50e1. Grouped rows, the "Show more"/"Show less" row and the screen
   reader provider name follow ModelPickerContent.tsx and ModelListRow.tsx
   @ c4905e1. The provider jump row stands in for ModelPickerSidebar.tsx
   @ c4905e1. MIT, see LICENSE.shell. */
"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search, Settings2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  apiIds,
  cliIds,
  isCli,
  providers,
  validModel,
  type CliId,
  type CliStatus,
  type ModelInfo,
  type Provider,
  type ProviderState,
  type Selection,
} from "@/lib/providers";
import {
  displayName,
  modelLabel,
  presetModel,
  sameAsId,
  variantBase,
  vendorNames,
  vendorOf,
  isVendor,
  type Vendor,
} from "@/lib/model-catalog";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import {
  knownCatalogs,
  rememberCli,
  useKnownClis,
  type KnownClis,
} from "@/shell/hooks/useCliCatalogs";
import { cn } from "@/shell/lib/utils";
import { providerRequest } from "../settings/ProviderAuthenticationSection";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { Spinner } from "../ui/spinner";
import { ComposerControl } from "./ComposerControl";
import { ModelIcon, ProviderModelIcon } from "./ProviderModelIcon";

type CheckResult = { provider: CliId; status: CliStatus | null };
type Row = Omit<ModelInfo, "vendor"> & {
  provider: Provider;
  key: string;
  vendor?: Vendor;
};
type Group = {
  key: string;
  provider: Provider;
  label: string;
  detail?: string;
  rows: Row[];
  /** A CLI still being checked for the first time in this browser. */
  pending?: boolean;
};
type Entry =
  | { kind: "row"; key: string; row: Row }
  | { kind: "more"; key: string; count: number; expanded: boolean };
type Section = { group: Group; entries: Entry[]; twins: ReadonlySet<string> };

// Each provider shows a few current models so every group fits on the first
// screen. Older models and variants wait behind "Show more". Search always
// shows every match.
const collapseOver = 6;
const collapsedRows = 5;

function modelKey({ provider, model }: Selection) {
  return `model:${provider.length}:${provider}${model}`;
}

// The saved choice stays listed even when the provider stops reporting it.
// OpenCode accepts only models explicitly reported by this connection.
function withSaved(provider: Provider, list: ModelInfo[], saved?: string) {
  if (
    !saved ||
    provider === "opencode" ||
    !validModel(saved) ||
    list.some((m) => m.id === saved)
  )
    return list;
  // A saved alias such as `opus`, or a Gemini ID saved as `models/…`, takes
  // the place of the row it selects.
  const bare = saved.replace(/^models\//, "");
  const same = list.findIndex(
    (m) =>
      m.aliases?.includes(saved) || (provider === "google" && m.id === bare),
  );
  return same < 0
    ? [presetModel(provider, saved), ...list]
    : list.map((m, i) => (i === same ? { ...m, id: saved } : m));
}

function cliList(provider: CliId, status: CliStatus) {
  const reported = new Set(status.models);
  return status.catalog?.length
    ? status.catalog.filter((m) => reported.has(m.id))
    : status.models.map((id) => presetModel(provider, id));
}

/** The model part of an ID, without its connection or variant tag. */
function modelTail(id: string) {
  return id.slice(id.lastIndexOf("/") + 1).replace(/:[^:]*$/, "");
}

// API groups come first because they are known when the picker opens. CLI
// groups follow in a fixed order. A CLI still being checked shows its last
// list, or a placeholder the first time, so arriving checks never reorder.
function catalogGroups(
  state: ProviderState,
  checks: CheckResult[],
  checking: boolean,
  clis: KnownClis,
) {
  const groups: Group[] = [];
  function add(
    provider: Provider,
    key: string,
    list: ModelInfo[],
    label: string = providers[provider].name,
    detail?: string,
  ) {
    const seen = new Set<string>();
    const rows: Row[] = [];
    for (const m of list) {
      if (!validModel(m.id) || seen.has(m.id)) continue;
      seen.add(m.id);
      rows.push({
        ...m,
        vendor: isVendor(m.vendor) ? m.vendor : undefined,
        provider,
        key: modelKey({ provider, model: m.id }),
      });
    }
    if (rows.length) groups.push({ key, provider, label, detail, rows });
  }
  if (!state.local) return groups;
  // API catalogs come from the server cache filled in Settings. Opening the
  // picker never sends a key to a provider.
  for (const provider of apiIds) {
    if (!state.keys[provider]) continue;
    const list = state.catalogs?.[provider] ?? providers[provider].presets;
    add(provider, provider, withSaved(provider, list, state.models[provider]));
  }
  for (const provider of cliIds) {
    const check = checks.find((c) => c.provider === provider);
    const status = check ? check.status : checking ? clis[provider] : null;
    if (status === undefined) {
      const label = providers[provider].name;
      groups.push({ key: provider, provider, label, rows: [], pending: true });
      continue;
    }
    if (!status?.connected) continue;
    const list = cliList(provider, status);
    if (provider !== "opencode") {
      add(
        provider,
        provider,
        withSaved(provider, list, state.models[provider]),
      );
      continue;
    }
    // One group per OpenCode connection, in the order OpenCode reports them.
    const labels = new Map(status.connections?.map((c) => [c.value, c.label]));
    const byConnection = new Map<string, ModelInfo[]>();
    for (const m of list) {
      const connection = m.id.slice(0, m.id.indexOf("/"));
      const label = m.group ?? labels.get(connection) ?? connection;
      byConnection.set(label, [...(byConnection.get(label) ?? []), m]);
    }
    for (const [label, models] of byConnection)
      add(provider, "opencode:" + label, models, label, "via OpenCode");
  }
  // One maker per model, so a model listed by several connections keeps the
  // same mark even where its ID does not name the maker.
  const rows = groups.flatMap((group) => group.rows);
  const makers = new Map<string, Vendor>();
  for (const row of rows) {
    row.vendor ??= vendorOf(shortId(row), row.name);
    if (row.vendor) makers.set(modelTail(row.id), row.vendor);
  }
  for (const row of rows) row.vendor ??= makers.get(modelTail(row.id));
  return groups;
}

/** The ID part a row shows when its name differs from it. */
function shortId(row: Row) {
  return row.provider === "opencode"
    ? row.id.slice(row.id.indexOf("/") + 1)
    : row.id;
}
function searchText(row: Row, group: Group) {
  return [
    providers[row.provider].name,
    group.label,
    displayName(row.provider, row),
    row.id,
    row.vendor && vendorNames[row.vendor],
  ]
    .join(" ")
    .toLowerCase();
}

function ModelListRow({
  row,
  group,
  selected,
  disabled,
  twin,
}: {
  row: Row;
  group: Group;
  selected: boolean;
  disabled: boolean;
  /** Another row in the group has the same name, so the ID always shows. */
  twin: boolean;
}) {
  const name = displayName(row.provider, row);
  const id = row.name && (twin || !sameAsId(row.name, row.id));
  return (
    <Combobox.Item
      value={row.key}
      disabled={disabled}
      title={[row.id, row.description].filter(Boolean).join("\n")}
      data-slot="combobox-item"
      className="group relative flex min-h-9 w-full min-w-0 cursor-pointer items-center rounded-sm px-2 py-1 outline-none not-data-disabled:hover:bg-foreground/[0.09] data-disabled:pointer-events-none data-disabled:opacity-64 data-highlighted:bg-foreground/[0.09] data-highlighted:text-accent-foreground sm:min-h-7 forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]!"
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
        data-slot="combobox-item-content"
      >
        <ModelIcon provider={row.provider} vendor={row.vendor} />
        {/* The name keeps the row. When the ID does not fit beside it, the ID
            wraps onto a clipped second line instead of cutting the name. */}
        <span
          className={cn(
            "flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2",
            !twin && "h-5 overflow-hidden",
          )}
        >
          <span className="flex min-w-0 max-w-full items-center gap-2">
            <span className="min-w-0 truncate text-sm leading-5 font-normal">
              {name}
              {/* The group heading names the provider. Repeat it for each option. */}
              <span className="sr-only">, {group.label}</span>
            </span>
            {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
          </span>
          {id && (
            // The tooltip and the option description carry the full ID.
            <span
              aria-hidden
              className={cn(
                "min-w-0 truncate text-xs leading-5 text-muted-foreground",
                twin
                  ? "basis-full"
                  : "ml-auto max-w-1/2 min-w-[6ch] text-right",
              )}
            >
              {shortId(row)}
            </span>
          )}
        </span>
      </div>
    </Combobox.Item>
  );
}

function MoreRow({
  value,
  count,
  expanded,
  group,
  disabled,
}: {
  value: string;
  count: number;
  expanded: boolean;
  group: Group;
  disabled: boolean;
}) {
  return (
    <Combobox.Item
      value={value}
      disabled={disabled}
      aria-expanded={expanded}
      data-slot="combobox-item"
      className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm text-muted-foreground outline-none not-data-disabled:hover:bg-foreground/[0.09] data-disabled:pointer-events-none data-disabled:opacity-64 data-highlighted:bg-foreground/[0.09] data-highlighted:text-foreground sm:min-h-7 forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]!"
    >
      <ChevronDown
        className={cn("size-4 shrink-0", expanded && "rotate-180")}
        aria-hidden
      />
      <span className="truncate">
        {expanded ? "Show less" : `Show ${count} more`}
        <span className="sr-only"> {group.label} models</span>
      </span>
    </Combobox.Item>
  );
}

export function ProviderModelPicker({
  state,
  onChange,
  onProviders,
  compact = false,
}: {
  state: ProviderState;
  onChange: (next: ProviderState) => void;
  onProviders: () => void;
  /** Narrow composers show an icon-sized trigger. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchHeight, setSearchHeight] = useState<number>();
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const clis = useKnownClis();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The current model is brought into view once per open.
  const revealed = useRef(false);
  const isCoarsePointer = useMediaQuery({ pointer: "coarse" });
  const { active } = state;

  useEffect(() => {
    if (!open || !state.local || state.platform) return;
    const controller = new AbortController();
    const { signal } = controller;
    cliIds.forEach(async (provider) => {
      const status: CliStatus | null = await providerRequest(
        { action: "status", provider },
        signal,
      )
        .then((response) => response.json())
        .catch(() => null);
      if (signal.aborted) return;
      setChecks((prev) => [...prev, { provider, status }]);
      if (status) rememberCli(provider, status);
    });
    return () => controller.abort();
  }, [open, state.local, state.platform]);

  const checking =
    state.local && !state.platform && checks.length < cliIds.length;
  const groups = catalogGroups(state, checks, checking, clis);
  const rows = groups.flatMap((group) => group.rows);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const activeKey = modelKey(active);
  const sections = groups.flatMap((group): Section[] => {
    if (group.pending)
      return terms.length ? [] : [{ group, entries: [], twins: new Set() }];
    const matched = group.rows.filter((row) => {
      const text = searchText(row, group);
      return terms.every((term) => text.includes(term));
    });
    if (!matched.length) return [];
    let shown = matched;
    let toggle: Entry | undefined;
    if (!terms.length) {
      const ids = new Set(group.rows.map((row) => row.id));
      const main = matched.filter(
        (row) => !row.legacy && !variantBase(row.id, ids),
      );
      const pool = main.length ? main : matched;
      let short =
        pool.length > collapseOver ? pool.slice(0, collapsedRows) : pool;
      const selected = matched.find((row) => row.key === activeKey);
      if (selected && !short.includes(selected)) short = [...short, selected];
      if (short.length < matched.length) {
        const more = expanded.has(group.key);
        if (!more) shown = short;
        toggle = {
          kind: "more",
          key: "more:" + group.key,
          count: matched.length - short.length,
          expanded: more,
        };
      }
    }
    const entries: Entry[] = shown.map((row) => ({
      kind: "row",
      key: row.key,
      row,
    }));
    if (toggle) entries.push(toggle);
    const names = shown.map((row) => displayName(row.provider, row));
    const twins = new Set(names.filter((n, i) => names.indexOf(n) !== i));
    return [{ group, entries, twins }];
  });
  const visible = sections.flatMap(({ entries }) => entries);
  const failed = checks
    .filter(({ status }) => !status)
    .map(({ provider }) => providers[provider].name);
  const catalog = isCli(active.provider)
    ? knownCatalogs(clis)[active.provider]
    : state.catalogs?.[active.provider];
  const label = modelLabel(active.provider, active.model, catalog);
  const activeInfo = catalog?.find((m) => m.id === active.model);
  const activeVendor = isVendor(activeInfo?.vendor)
    ? activeInfo.vendor
    : vendorOf(
        active.model.slice(active.model.indexOf("/") + 1),
        activeInfo?.name,
      );

  // Shows the current model when its group arrives after the popup opened.
  // The user's own scrolling or search always wins.
  useLayoutEffect(() => {
    if (!open || revealed.current) return;
    if (query) {
      revealed.current = true;
      return;
    }
    const list = listRef.current;
    const option = list?.querySelector<HTMLElement>(
      '[role="option"][aria-selected="true"]',
    );
    const viewport = list?.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    if (!option || !viewport) return;
    revealed.current = true;
    const frame = viewport.getBoundingClientRect();
    const box = option.getBoundingClientRect();
    // The popup may still be scaling in. Measure in layout pixels.
    const scale = frame.height / viewport.offsetHeight || 1;
    const top = (box.top - frame.top) / scale;
    const height = box.height / scale;
    if (top >= 0 && top + height <= viewport.clientHeight) return;
    if (viewport.scrollTop > 0) return;
    viewport.scrollTop += top - (viewport.clientHeight - height) / 2;
  });

  function jump(key: string) {
    const list = listRef.current;
    const viewport = list?.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    const target = list?.querySelector<HTMLElement>(
      `[data-model-group="${CSS.escape(key)}"]`,
    );
    if (!viewport || !target) return;
    revealed.current = true;
    const scale =
      viewport.getBoundingClientRect().height / viewport.offsetHeight || 1;
    viewport.scrollTop +=
      (target.getBoundingClientRect().top -
        viewport.getBoundingClientRect().top) /
      scale;
  }

  async function select(key: string) {
    const row = rows.find((r) => r.key === key);
    if (!row || saving || !open) return;
    const selection = { provider: row.provider, model: row.id };
    if (key === activeKey) {
      setOpen(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await providerRequest({
        action: "select",
        ...selection,
      });
      const next: ProviderState = await response.json();
      if (modelKey(next.active) !== key)
        throw Error("The selected model was unavailable.");
      onChange(next);
      setOpen(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Couldn’t switch models. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        if (next) {
          setChecks([]);
          setExpanded(new Set());
          setQuery("");
          setError("");
          revealed.current = false;
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl
            type="button"
            aria-label={"Choose provider and model · " + label}
            size="xs"
            data-chat-provider-model-picker="true"
            title={`${providers[active.provider].name} · ${label}${label === active.model ? "" : ` (${active.model})`}`}
            className={
              compact
                ? "size-11 px-0 data-popup-open:bg-accent"
                : "min-w-0 max-w-48 shrink justify-between whitespace-nowrap data-popup-open:bg-accent @max-[475px]/composer-surface:min-w-8"
            }
          />
        }
      >
        <span data-chat-provider-model-picker-icon className="contents">
          <ModelIcon
            provider={active.provider}
            vendor={activeVendor}
            fallback="provider"
            className={compact ? "mx-0! size-4" : "mx-0!"}
          />
        </span>
        <span
          data-chat-provider-model-picker-label
          className={
            compact ? "hidden" : "truncate @max-[475px]/composer-surface:hidden"
          }
        >
          {label}
        </span>
        <ChevronDown
          data-composer-control-chevron
          className={
            compact ? "hidden" : "@max-[475px]/composer-surface:hidden"
          }
        />
      </PopoverTrigger>
      <PopoverPopup
        ref={popupRef}
        aria-label="Choose model"
        initialFocus={isCoarsePointer ? popupRef : searchInputRef}
        align="start"
        side="top"
        collisionAvoidance={{ side: "shift", align: "shift" }}
        className="before:hidden"
        padding="none"
        touchBackdrop
      >
        <div
          data-model-picker-content="true"
          style={
            query && searchHeight
              ? { minHeight: `min(${searchHeight}px, var(--available-height))` }
              : undefined
          }
          className="relative flex max-h-(--available-height) w-[min(22.5rem,calc(100vw-1.5rem))] flex-col overflow-hidden bg-muted/40"
        >
          <Combobox.Root<string>
            inline
            open
            autoHighlight
            items={[
              ...rows.map((row) => row.key),
              ...groups.map((group) => "more:" + group.key),
            ]}
            filteredItems={visible.map((entry) => entry.key)}
            filter={null}
            // Base UI would otherwise fill the query with the selected key,
            // skip the grouped list and highlight the wrong row on open.
            inputValue={query}
            value={activeKey}
            onValueChange={(key, details) => {
              if (!key || details.reason !== "item-press") return;
              if (key.startsWith("more:")) {
                const group = key.slice(5);
                setExpanded((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(group)) next.add(group);
                  return next;
                });
              } else void select(key);
            }}
          >
            <label className="block min-w-0 shrink-0 cursor-text px-3 pt-2.5">
              <div className="relative -translate-y-px border-b border-border/70 pb-1.5 transition-colors focus-within:border-ring">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1.5 left-0 size-4 shrink-0 text-muted-foreground/55"
                />
                <Combobox.Input
                  ref={searchInputRef}
                  aria-label="Search models"
                  placeholder="Search models…"
                  value={query}
                  onChange={(e) => {
                    // Hold the search field in place as the list narrows above the composer.
                    if (!query) setSearchHeight(popupRef.current?.clientHeight);
                    setQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.nativeEvent.isComposing || e.keyCode === 229) {
                      e.preventBaseUIHandler();
                    } else if (e.key === "Escape" && !saving) {
                      e.preventDefault();
                      setOpen(false);
                    }
                  }}
                  className="flex w-full [&_input]:h-6.5 [&_input]:ps-5 [&_input]:font-sans [&_input]:leading-6.5"
                  render={
                    <Input
                      unstyled
                      size="sm"
                      className="rounded-none bg-transparent text-sm"
                    />
                  }
                />
              </div>
            </label>
            {!terms.length && sections.length > 1 && (
              // Pointer and touch shortcut to each provider. Keyboard users
              // can type a provider name, since search matches groups too.
              // Pending providers are listed too, so the row never appears
              // late and pushes the list down.
              <div
                role="group"
                aria-label="Jump to provider"
                className="flex shrink-0 gap-1 overflow-x-auto ps-2 pe-6 pt-1.5 [mask-image:linear-gradient(to_right,#000_calc(100%_-_1.5rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {sections.map(({ group }) => (
                  <button
                    key={group.key}
                    type="button"
                    tabIndex={-1}
                    aria-label={
                      group.detail
                        ? `${group.label} ${group.detail}`
                        : group.label
                    }
                    title={
                      group.detail
                        ? `${group.label} ${group.detail}`
                        : group.label
                    }
                    // Keep focus in the search field for the keyboard.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => jump(group.key)}
                    className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border/70 px-2 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-foreground/[0.09] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-8"
                  >
                    <ProviderModelIcon
                      provider={group.provider}
                      className="size-3.5"
                    />
                    {group.label}
                  </button>
                ))}
              </div>
            )}
            <ScrollArea
              observeContent
              scrollbarGutter
              scrollFade
              focusRing={false}
              className="h-auto max-h-80"
            >
              <Combobox.List
                ref={listRef}
                aria-label="Models"
                className="not-empty:scroll-py-1 not-empty:p-1"
              >
                {sections.map(({ group, entries, twins }) =>
                  group.pending ? (
                    // Holds the provider's place until its first check
                    // returns. The footer announces the check.
                    <div
                      key={group.key}
                      data-model-group={group.key}
                      aria-hidden
                      className="flex min-w-0 items-center gap-1.5 px-2 pt-1 pb-0.5 text-xs font-medium text-muted-foreground select-none not-first:mt-1 not-first:border-t not-first:border-border/50 not-first:pt-2"
                    >
                      <ProviderModelIcon
                        provider={group.provider}
                        className="size-3.5"
                      />
                      <span className="truncate">{group.label}</span>
                      <Spinner size="xs" className="ml-auto" />
                    </div>
                  ) : (
                    <Combobox.Group
                      key={group.key}
                      data-model-group={group.key}
                      className="not-first:mt-1 not-first:border-t not-first:border-border/50 not-first:pt-1"
                    >
                      <Combobox.GroupLabel className="flex min-w-0 items-center gap-1.5 px-2 pt-1 pb-0.5 text-xs font-medium text-muted-foreground select-none">
                        <ProviderModelIcon
                          provider={group.provider}
                          className="size-3.5"
                        />
                        <span className="truncate">{group.label}</span>
                        {group.detail && (
                          <span className="shrink-0 font-normal text-muted-foreground">
                            {group.detail}
                          </span>
                        )}
                      </Combobox.GroupLabel>
                      {entries.map((entry) =>
                        entry.kind === "row" ? (
                          <ModelListRow
                            key={entry.key}
                            row={entry.row}
                            group={group}
                            selected={entry.key === activeKey}
                            disabled={saving}
                            twin={twins.has(
                              displayName(entry.row.provider, entry.row),
                            )}
                          />
                        ) : (
                          <MoreRow
                            key={entry.key}
                            value={entry.key}
                            count={entry.count}
                            expanded={entry.expanded}
                            group={group}
                            disabled={saving}
                          />
                        ),
                      )}
                    </Combobox.Group>
                  ),
                )}
              </Combobox.List>
            </ScrollArea>
            {!visible.length && !checking && (
              <p
                role="status"
                className="px-3 py-4 text-center text-sm text-muted-foreground"
              >
                {!state.local
                  ? "Open Daykeel on localhost to switch models."
                  : rows.length
                    ? "No models found"
                    : "Connect a provider to choose a model."}
              </p>
            )}
          </Combobox.Root>
          {error && (
            <p role="alert" className="px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
          {failed.length > 0 && (
            <p
              role="status"
              className="px-3 py-2 text-xs text-muted-foreground"
            >
              Couldn’t check {failed.join(", ")}.
            </p>
          )}
          <div className="mt-auto flex shrink-0 items-center gap-2 border-t border-border/70 p-1">
            <Button
              type="button"
              size="sm"
              variant="ghost-muted"
              disabled={saving}
              onClick={() => {
                setOpen(false);
                onProviders();
              }}
            >
              <Settings2 /> Manage providers
            </Button>
            {(checking || saving) && (
              <span
                role="status"
                className="ml-auto flex items-center gap-1.5 pr-2 text-xs text-muted-foreground"
              >
                <Spinner size="xs" aria-hidden />{" "}
                {saving ? "Switching…" : "Checking…"}
              </span>
            )}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
