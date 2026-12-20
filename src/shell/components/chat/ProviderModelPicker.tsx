/* Adapted from apps/web/src/components/chat/{ProviderModelPicker,
   ModelPickerContent,ModelListRow}.tsx and components/ui/combobox.tsx
   @ 0cf50e1. At c4905e1: the provider rail follows ModelPickerSidebar.tsx;
   the one-provider pane, its collapsible connection sections, the single
   "Show more" row, the flat search across providers, the held search
   height and the arrow keys between rail and search follow
   ModelPickerContent.tsx; the screen reader provider name follows
   ModelListRow.tsx; the background scroll hold follows lockBackgroundScroll
   in ProviderModelPicker.tsx; the sections follow groupModelsBySubProvider
   in packages/client-runtime/src/providerSubProviders.ts. The mobile
   sheet and inline search follow apps/mobile/src/features/threads/
   ThreadSettingsSheet.tsx @ 0cf50e1. MIT, see
   LICENSE.shell. */
"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Toolbar } from "@base-ui/react/toolbar";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Search,
  Settings2,
  XIcon,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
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
import { SnapDrawer } from "../ui/snap-drawer";
import { Spinner } from "../ui/spinner";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "../ui/tooltip";
import { ComposerControl } from "./ComposerControl";
import { ModelIcon, ProviderModelIcon } from "./ProviderModelIcon";

type CheckResult = { provider: CliId; status: CliStatus | null };
type Row = Omit<ModelInfo, "vendor"> & {
  provider: Provider;
  key: string;
  vendor?: Vendor;
  /** The provider or OpenCode connection that serves the model. */
  source: string;
  /** Names the provider on the row in search results. */
  place: string;
};
/** One provider's models, or one OpenCode connection's. */
type Section = { key: string; label: string; name: string; rows: Row[] };
type TabStatus = "ready" | "checking" | "signed-out" | "missing" | "failed";
type Tab = { provider: Provider; status: TabStatus; sections: Section[] };
type Entry =
  | { kind: "row"; key: string; row: Row }
  | { kind: "more"; key: string; count: number; expanded: boolean }
  | { kind: "section"; key: string; count: number; expanded: boolean };
type Block = { section: Section; entries: Entry[]; twins: ReadonlySet<string> };

// Rail labels. Each is part of the provider's full name, which names the
// button, so speech input can use the word on screen.
const shortNames: Record<Provider, string> = {
  codex: "Codex",
  claude: "Claude",
  opencode: "OpenCode",
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Gemini",
  openrouter: "OpenRouter",
  groq: "Groq",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  xai: "xAI",
};
const statusNames: Record<Exclude<TabStatus, "ready">, string> = {
  checking: "checking",
  "signed-out": "not signed in",
  missing: "not installed",
  failed: "couldn’t check",
};

// Rendered heights in pixels. The pane takes the height of the tallest
// provider so switching providers never resizes the popup and moves the
// rail under the pointer. Pattern from ModelPickerContent.tsx.
const rowHeight = { fine: 32, coarse: 44 };
const paneChrome = 40; // The provider heading and the list padding.
const tabHeight = 48; // A 44px tab and its gap.
const paneCap = { fine: 352, coarse: 440 };
const noToggles: ReadonlySet<string> = new Set();
// A long list renders a page of rows at a time. The next page joins while
// the pane is still this far from its end, so scrolling never reaches it.
const pageRows = 60;
const nearEnd = 800;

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

// The rail keeps one order: the local CLIs, always listed on this computer,
// then each API provider with a key. A check that ends fills its tab in
// place, so tabs never move under the pointer.
function catalogTabs(
  state: ProviderState,
  checks: CheckResult[],
  checking: boolean,
  clis: KnownClis,
) {
  const tabs: Tab[] = [];
  if (!state.local) return tabs;
  function section(
    provider: Provider,
    key: string,
    list: ModelInfo[],
    label: string,
    name: string,
  ): Section {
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
        source: label,
        place: name,
      });
    }
    return { key, label, name, rows };
  }
  // Phones and linked devices have no local CLIs.
  if (!state.platform)
    for (const provider of cliIds) {
      const name = providers[provider].name;
      const check = checks.find((c) => c.provider === provider);
      const status = check ? check.status : checking ? clis[provider] : null;
      if (status === undefined) {
        tabs.push({ provider, status: "checking", sections: [] });
        continue;
      }
      if (!status?.connected) {
        tabs.push({
          provider,
          status: !status
            ? "failed"
            : status.installed
              ? "signed-out"
              : "missing",
          sections: [],
        });
        continue;
      }
      const list = cliList(provider, status);
      if (provider !== "opencode") {
        const saved = withSaved(provider, list, state.models[provider]);
        tabs.push({
          provider,
          status: "ready",
          sections: [section(provider, provider, saved, name, name)],
        });
        continue;
      }
      // One section per OpenCode connection, in the order OpenCode reports
      // them, like groupModelsBySubProvider.
      const labels = new Map(
        status.connections?.map((c) => [c.value, c.label]),
      );
      const byConnection = new Map<string, ModelInfo[]>();
      for (const m of list) {
        const connection = m.id.slice(0, m.id.indexOf("/"));
        const label = m.group ?? labels.get(connection) ?? connection;
        byConnection.set(label, [...(byConnection.get(label) ?? []), m]);
      }
      const sections = [...byConnection].map(([label, models]) =>
        section(
          provider,
          "opencode:" + label,
          models,
          label,
          `${label} via OpenCode`,
        ),
      );
      tabs.push({ provider, status: "ready", sections });
    }
  // API catalogs come from the server cache filled in Settings. Opening the
  // picker never sends a key to a provider.
  for (const provider of apiIds) {
    if (!state.keys[provider]) continue;
    const name = providers[provider].name;
    const list = state.catalogs?.[provider] ?? providers[provider].presets;
    const saved = withSaved(provider, list, state.models[provider]);
    tabs.push({
      provider,
      status: "ready",
      sections: [section(provider, provider, saved, name, name)],
    });
  }
  // One maker per model, so a model listed by several connections keeps the
  // same mark even where its ID does not name the maker.
  const rows = tabs.flatMap((tab) => tab.sections.flatMap((s) => s.rows));
  const makers = new Map<string, Vendor>();
  for (const row of rows) {
    row.vendor ??= vendorOf(shortId(row), row.name);
    if (row.vendor) makers.set(modelTail(row.id), row.vendor);
  }
  for (const row of rows) row.vendor ??= makers.get(modelTail(row.id));
  return tabs;
}

/** A toggle keeps its list index and only adds or removes the rows below
    it, so the keyboard highlight stays on the toggle the user pressed. */
function tabBlocks(
  tab: Tab,
  toggled: ReadonlySet<string>,
  activeKey: string,
): Block[] {
  if (tab.status !== "ready") return [];
  const sectioned = tab.provider === "opencode";
  // The connection with the current model starts open, else the first.
  const opened = sectioned
    ? (
        tab.sections.find((s) => s.rows.some((r) => r.key === activeKey)) ??
        tab.sections[0]
      )?.key
    : undefined;
  return tab.sections.map((section) => {
    const entries: Entry[] = [];
    if (sectioned) {
      const key = "section:" + section.key;
      const expanded = (section.key === opened) !== toggled.has(key);
      entries.push({
        kind: "section",
        key,
        count: section.rows.length,
        expanded,
      });
      if (!expanded) return { section, entries, twins: new Set() };
    }
    // Older models and variants wait behind one "Show more" row after the
    // current ones, and open below it.
    const ids = new Set(section.rows.map((row) => row.id));
    const main = section.rows.filter(
      (row) => !row.legacy && !variantBase(row.id, ids),
    );
    let short = main.length ? main : section.rows;
    const selected = section.rows.find((row) => row.key === activeKey);
    if (selected && !short.includes(selected)) short = [...short, selected];
    const listed = new Set(short);
    const older = section.rows.filter((row) => !listed.has(row));
    const more = "more:" + section.key;
    const showAll = older.length > 0 && toggled.has(more);
    for (const row of short) entries.push({ kind: "row", key: row.key, row });
    if (older.length)
      entries.push({
        kind: "more",
        key: more,
        count: older.length,
        expanded: showAll,
      });
    if (showAll)
      for (const row of older) entries.push({ kind: "row", key: row.key, row });
    return {
      section,
      entries,
      twins: twinNames(showAll ? [...short, ...older] : short),
    };
  });
}

/** Names shown more than once, so those rows always show their IDs. */
function twinNames(rows: Row[], by: (row: Row) => string = () => "") {
  const names = rows.map((row) => by(row) + displayName(row.provider, row));
  return new Set(names.filter((n, i) => names.indexOf(n) !== i));
}

/** The ID part a row shows when its name differs from it. */
function shortId(row: Pick<Row, "id" | "provider">) {
  return row.provider === "opencode"
    ? row.id.slice(row.id.indexOf("/") + 1)
    : row.id;
}
function searchText(row: Row) {
  return [
    providers[row.provider].name,
    row.source,
    displayName(row.provider, row),
    row.id,
    row.vendor && vendorNames[row.vendor],
  ]
    .join(" ")
    .toLowerCase();
}

/** How far below the top of a scroll pane an element sits, in layout
    pixels: the popup may still be scaling in. */
function offsetIn(viewport: HTMLElement, el: HTMLElement) {
  const frame = viewport.getBoundingClientRect();
  const scale = frame.height / viewport.offsetHeight || 1;
  return (el.getBoundingClientRect().top - frame.top) / scale;
}

// Leave the heading in place when possible. At the bottom, make room for
// the first few models, including any names that wrap on a narrow screen.
function toggleTop(viewport: HTMLElement, toggle: HTMLElement, top: number) {
  if (toggle.dataset.expanded !== "true") return top;
  let room = viewport.clientHeight - toggle.offsetHeight - 4;
  let row = toggle.nextElementSibling;
  for (let i = 0; i < 3 && row instanceof HTMLElement; i++) {
    if (row.hasAttribute("data-model-toggle")) break;
    room -= row.offsetHeight;
    row = row.nextElementSibling;
  }
  // Keep "Show less" clear of its connection's sticky heading.
  const header = toggle.parentElement?.querySelector<HTMLElement>(
    "[data-model-section-toggle]",
  );
  const minTop = header && header !== toggle ? header.offsetHeight : 0;
  return Math.min(top, Math.max(minTop, room));
}

/** Keeps wheel and touch scrolling over the picker from moving the page
    behind it: only a picker region that can scroll takes the gesture, and
    its overscroll-contain stops it at either end. */
function holdPageScroll(popup: HTMLElement) {
  const doc = popup.ownerDocument;
  function scrolls(target: EventTarget | null) {
    for (
      let el = target instanceof Element ? target : null;
      el && el !== popup;
      el = el.parentElement
    )
      if (
        el.scrollHeight > el.clientHeight + 1 &&
        /auto|scroll/.test(getComputedStyle(el).overflowY)
      )
        return true;
    return false;
  }
  function hold(event: Event) {
    // Pinch zoom stays with the browser.
    if (event instanceof WheelEvent && event.ctrlKey) return;
    if (typeof TouchEvent !== "undefined" && event instanceof TouchEvent)
      if (event.touches.length > 1) return;
    if (
      event.cancelable &&
      event.target instanceof Node &&
      popup.contains(event.target) &&
      !scrolls(event.target)
    )
      event.preventDefault();
  }
  const options = { capture: true, passive: false };
  doc.addEventListener("wheel", hold, options);
  doc.addEventListener("touchmove", hold, options);
  return () => {
    doc.removeEventListener("wheel", hold, options);
    doc.removeEventListener("touchmove", hold, options);
  };
}

const itemClassName =
  "group relative flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 outline-none not-data-disabled:hover:bg-foreground/[0.09] data-disabled:pointer-events-none data-disabled:opacity-64 data-highlighted:bg-foreground/[0.09] data-highlighted:text-accent-foreground pointer-coarse:min-h-11 forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]!";
// A connection's heading stays at the top of the pane while its models
// scroll under it, so a long list always names its connection and keeps
// its close control in reach. Its tint is layered on an opaque surface so
// the rows never show through.
const sectionToggleClassName = cn(
  itemClassName,
  "sticky top-0 z-10 bg-popover bg-[linear-gradient(var(--section-tint),var(--section-tint))] [--section-tint:color-mix(in_srgb,var(--muted)_40%,transparent)] not-data-disabled:hover:bg-popover not-data-disabled:hover:[--section-tint:color-mix(in_srgb,var(--foreground)_9%,transparent)] data-highlighted:bg-popover data-highlighted:[--section-tint:color-mix(in_srgb,var(--foreground)_9%,transparent)] forced-colors:bg-none",
);

// Rows keep their identity between renders, so a new highlight, toggle or
// page renders only the rows that changed.
const ModelListRow = memo(function ModelListRow({
  row,
  selected,
  disabled,
  detail,
  layout,
  spoken,
}: {
  row: Row;
  selected: boolean;
  disabled: boolean;
  /** The ID, or the provider in search results. */
  detail?: string;
  /** `fit` shows the detail beside the name only when all of it fits,
      `wrap` moves it under the name when it does not, `stack` always puts
      its first line there. Nothing is cut sideways. */
  layout: "fit" | "wrap" | "stack";
  /** The provider read after the name. */
  spoken: string;
}) {
  const name = displayName(row.provider, row);
  // A long name wraps on a phone instead of being cut.
  const label = (
    <span
      data-model-name
      className="col-start-1 row-start-1 min-w-0 text-sm leading-5 font-normal wrap-break-word"
    >
      {name}
      {/* The icon shows the model's maker. Name the provider in speech. */}
      <span className="sr-only">, {spoken}</span>
    </span>
  );
  return (
    <Combobox.Item
      value={row.key}
      disabled={disabled}
      title={[row.id, row.description].filter(Boolean).join("\n")}
      data-slot="combobox-item"
      className={itemClassName}
    >
      <ModelIcon provider={row.provider} vendor={row.vendor} />
      {!detail ? (
        <span className="flex min-w-0 flex-1">{label}</span>
      ) : layout === "stack" ? (
        <span className="flex min-w-0 flex-1 flex-col">
          {label}
          <span
            aria-hidden
            className="max-h-5 overflow-hidden text-xs leading-5 text-muted-foreground wrap-anywhere"
          >
            {detail}
          </span>
        </span>
      ) : layout === "wrap" ? (
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          {label}
          <span
            aria-hidden
            className="ml-auto max-w-full text-right text-xs leading-5 text-muted-foreground wrap-break-word"
          >
            {detail}
          </span>
        </span>
      ) : (
        // The name sizes the row. A copy of it lays out the ID after it, in a
        // layer the size of the name, so an ID that does not fit beside the
        // name wraps out of sight instead of cutting it. The tooltip keeps
        // the full ID.
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
          {label}
          <span
            aria-hidden
            className="col-start-1 row-start-1 flex flex-wrap items-baseline gap-x-2 overflow-hidden [contain:size]"
          >
            <span className="invisible min-w-0 text-sm leading-5 wrap-break-word">
              {name}
            </span>
            <span className="ml-auto max-w-full text-right text-xs leading-5 text-muted-foreground wrap-anywhere">
              {detail}
            </span>
          </span>
        </span>
      )}
      {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
    </Combobox.Item>
  );
});

function ToggleRow({
  entry,
  label,
  disabled,
}: {
  entry: Extract<Entry, { kind: "more" | "section" }>;
  label: string;
  disabled: boolean;
}) {
  if (entry.kind === "section")
    return (
      <Combobox.Item
        value={entry.key}
        disabled={disabled}
        data-expanded={entry.expanded}
        data-slot="combobox-item"
        data-model-section-toggle
        data-model-toggle={entry.key}
        className={sectionToggleClassName}
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
            entry.expanded && "rotate-90",
          )}
        />
        <span className="min-w-0 flex-1 text-sm leading-5 font-medium wrap-break-word">
          {label}
        </span>{" "}
        <span className="shrink-0 text-xs text-muted-foreground">
          {entry.count} {entry.count === 1 ? "model" : "models"}
          {/* An option has no expanded state in ARIA 1.2, and Chrome drops
              aria-expanded from one, so the name carries it. */}
          <span className="sr-only">
            , {entry.expanded ? "expanded" : "collapsed"}
          </span>
        </span>
      </Combobox.Item>
    );
  return (
    <Combobox.Item
      value={entry.key}
      disabled={disabled}
      data-expanded={entry.expanded}
      data-slot="combobox-item"
      data-model-toggle={entry.key}
      className={cn(
        itemClassName,
        "text-sm text-muted-foreground data-highlighted:text-foreground",
      )}
    >
      <ChevronDown
        className={cn("size-4 shrink-0", entry.expanded && "rotate-180")}
        aria-hidden
      />
      <span className="min-w-0">
        {entry.expanded ? "Show less" : `Show ${entry.count} more`}
        <span className="sr-only"> {label} models</span>
      </span>
    </Combobox.Item>
  );
}

// The end padding holds the selected tab's bar inside the button.
const railButtonClassName =
  "relative flex min-h-11 w-full shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md py-1 ps-1 pe-1.5 text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-pressed:bg-foreground/[0.09] aria-pressed:text-foreground forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:outline-[Highlight]";

function ProviderRail({
  tabs,
  selected,
  railRef,
  tooltips,
  onSelect,
  onFocusSearch,
}: {
  tabs: Tab[];
  selected: Provider;
  railRef: RefObject<HTMLDivElement | null>;
  /** Pointer users get the full name on hover. Touch reads the label. */
  tooltips: boolean;
  onSelect: (provider: Provider) => void;
  onFocusSearch: () => void;
}) {
  return (
    <Toolbar.Root
      ref={railRef}
      orientation="vertical"
      aria-label="Providers"
      data-model-picker-rail
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          onFocusSearch();
        }
      }}
      // Scrolls only when more providers than fit are connected.
      className="flex w-20 shrink-0 touch-pan-y flex-col gap-1 overflow-y-auto overscroll-contain border-e border-border/70 bg-muted/30 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map(({ provider, status }) => {
        const name = providers[provider].name;
        const note = status === "ready" ? "" : statusNames[status];
        const pressed = provider === selected;
        const button = (
          <Toolbar.Button
            key={provider}
            type="button"
            aria-pressed={pressed}
            aria-label={note ? `${name}, ${note}` : name}
            data-model-picker-provider={provider}
            // A pointer press keeps focus where it was, so the search keeps
            // the keys and touch keeps the on-screen keyboard down.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect(provider)}
            className={railButtonClassName}
          >
            {pressed && (
              <span
                aria-hidden
                className="absolute inset-y-3 end-0.5 w-0.75 rounded-full bg-primary forced-colors:bg-[Highlight]"
              />
            )}
            {status === "checking" ? (
              <Spinner size="md" aria-hidden role="presentation" />
            ) : (
              <ProviderModelIcon
                provider={provider}
                className={cn("size-4.5", status !== "ready" && "opacity-45")}
              />
            )}
            <span className="max-w-full text-[10px] leading-3.5 font-medium wrap-anywhere">
              {shortNames[provider]}
            </span>
          </Toolbar.Button>
        );
        if (!tooltips) return button;
        return (
          <Tooltip key={provider}>
            <TooltipTrigger render={button} />
            <TooltipPopup side="left" sideOffset={8}>
              {note
                ? `${name} · ${note[0].toUpperCase()}${note.slice(1)}`
                : name}
            </TooltipPopup>
          </Tooltip>
        );
      })}
    </Toolbar.Root>
  );
}

function paneMessage(tab: Tab | undefined, state: ProviderState) {
  if (!tab)
    return state.local
      ? "Connect a provider to choose a model."
      : "Open Daykeel on localhost to switch models.";
  const name = providers[tab.provider].name;
  switch (tab.status) {
    case "signed-out":
      return `${name} isn’t signed in. Sign in from Manage providers.`;
    case "missing":
      return `${name} isn’t installed on this computer.`;
    case "failed":
      return `Couldn’t check ${name}. Open the picker again to retry.`;
    default:
      return tab.sections.some((s) => s.rows.length)
        ? ""
        : `${name} reported no models.`;
  }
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
  // Counts opens, so each starts a fresh list even when it interrupts the
  // previous close.
  const [opened, setOpened] = useState(0);
  const [query, setQuery] = useState("");
  // The model pane's height as the popup opened, held while it is open.
  const [heldPane, setHeldPane] = useState<number>();
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const clis = useKnownClis();
  const [tab, setTab] = useState<Provider>();
  // Sections and "Show more" rows the user opened or closed this time.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(noToggles);
  // The toggle just pressed and its place in the pane before the list changes.
  const pressedToggle = useRef<{ key: string; top: number }>(undefined);
  // When and where a pointer last pressed a toggle, so the second press of
  // a double tap or click never undoes it or picks a model.
  const toggledAt = useRef({ time: -Infinity, x: 0, y: 0 });
  // Where focus was in the list, so a fresh list can take it back.
  const lastFocus = useRef<string>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The current model is brought into view once per pane.
  const revealed = useRef(false);
  const isCoarsePointer = useMediaQuery({ pointer: "coarse" });
  const phone = useMediaQuery("max-md");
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

  const attachPopup = useCallback((node: HTMLDivElement | null) => {
    popupRef.current = node;
    const release = node ? holdPageScroll(node) : undefined;
    return () => {
      popupRef.current = null;
      release?.();
    };
  }, []);

  const checking =
    state.local && !state.platform && checks.length < cliIds.length;
  // The same rows on every render, so unchanged rows skip rendering.
  const tabs = useMemo(
    () => catalogTabs(state, checks, checking, clis),
    [state, checks, checking, clis],
  );
  const rows = useMemo(
    () => tabs.flatMap((t) => t.sections.flatMap((s) => s.rows)),
    [tabs],
  );
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const activeKey = modelKey(active);
  const shown =
    tabs.find((t) => t.provider === tab) ??
    tabs.find((t) => t.provider === active.provider) ??
    tabs[0];
  const showRail = !searching && tabs.length > 1;
  const pane = searching ? "search" : shown?.provider;

  // Search is one flat list across every provider, in rail order.
  const found = searching
    ? rows.filter((row) => {
        const text = searchText(row);
        return terms.every((term) => text.includes(term));
      })
    : [];
  const foundTwins = twinNames(found, (row) => row.place + "\n");
  const blocks =
    !searching && shown ? tabBlocks(shown, toggled, activeKey) : [];
  const listed = searching
    ? found.map((row) => row.key)
    : blocks.flatMap((block) => block.entries.map((entry) => entry.key));
  // A long list renders a page at a time, so a 284-model connection costs
  // one page to open, search or clear. T3 virtualizes this list instead.
  // Each provider and each search starts again at one page. A provider's
  // current model always renders, so the pane can show and highlight it.
  const pageKey = `${pane}\n${terms.join(" ")}`;
  const [paged, setPaged] = useState({ key: pageKey, rows: pageRows });
  if (paged.key !== pageKey) setPaged({ key: pageKey, rows: pageRows });
  const cut = Math.max(
    paged.key === pageKey ? paged.rows : pageRows,
    searching ? 0 : listed.indexOf(activeKey) + 1 + pageRows / 2,
  );
  // A short tail renders with the page instead of joining later.
  const partial = listed.length > cut + pageRows / 2;
  const visible = partial ? listed.slice(0, cut) : listed;
  let room = visible.length;
  const pageBlocks = blocks.flatMap((block) => {
    if (room <= 0) return [];
    const entries = block.entries.slice(0, room);
    room -= entries.length;
    return [{ ...block, entries }];
  });
  const message = searching
    ? found.length
      ? ""
      : "No models found"
    : paneMessage(shown, state);

  // Fit the tallest provider as it first opens, so neither switching tabs
  // nor opening a section resizes the popup. The pane scrolls past the cap.
  // A list never checked before has no size yet, so it gets the cap: the
  // popup then opens at the size it keeps.
  const rowPx = isCoarsePointer ? rowHeight.coarse : rowHeight.fine;
  const cap = isCoarsePointer ? paneCap.coarse : paneCap.fine;
  const unknown = tabs.some((t) => t.status === "checking");
  const tallest = Math.max(
    showRail ? tabs.length * tabHeight + 4 : 0,
    ...tabs.map((t) => {
      const count =
        t.status === "ready"
          ? tabBlocks(t, noToggles, activeKey).reduce(
              (n, block) => n + block.entries.length,
              0,
            )
          : 0;
      return paneChrome + Math.max(count, 3) * rowPx;
    }),
  );
  const paneHeight = tabs.length
    ? unknown
      ? cap
      : Math.min(tallest, cap)
    : undefined;
  // Base UI places the popup by the size it has as it opens and keeps that
  // place, so a popup that grew afterwards would rise off the top of a short
  // screen. The pane keeps its first height until the popup closes: lists
  // that arrive later, a search, an error or a status line resize the list
  // inside it instead.
  if (open && heldPane === undefined && paneHeight) setHeldPane(paneHeight);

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

  // Base UI keeps the highlighted index when the list changes, so it would
  // land on whichever row now holds that place. A new provider, or rows
  // that arrive after the pane opened, start a fresh list instead: the
  // current model highlighted when it is listed, else nothing. A search
  // keeps the list, so typing never replaces the field being typed in.
  const ready = shown?.status === "ready";
  const sectioned = !searching && ready && shown?.provider === "opencode";
  const paneKey = `${shown?.provider}:${ready}`;
  const [listKey, setListKey] = useState(paneKey);
  if (!searching && listKey !== paneKey) setListKey(paneKey);
  // A picker reopened while it still fades out keeps its popup, and Base UI
  // would keep the highlight from before. Each open starts a fresh list.
  const rootKey = `${listKey}#${opened}`;

  function paneViewport() {
    return listRef.current?.closest<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
  }

  function focusSearch() {
    searchInputRef.current?.focus({ preventScroll: true });
  }

  // The fresh list takes focus back from the field or tab that had it.
  useLayoutEffect(() => {
    const doc = contentRef.current?.ownerDocument;
    const focused = doc?.activeElement;
    if (!doc || (focused && focused !== doc.body)) return;
    if (lastFocus.current === "search") focusSearch();
    else if (lastFocus.current)
      railRef.current
        ?.querySelector<HTMLElement>(
          `[data-model-picker-provider="${lastFocus.current}"]`,
        )
        ?.focus();
  }, [rootKey]);

  // Each provider, and the end of a search, starts the pane at its top.
  useLayoutEffect(() => {
    const viewport = paneViewport();
    if (viewport) viewport.scrollTop = 0;
    revealed.current = false;
  }, [pane, phone]);

  // Scroll only the model pane. Closing a connection from its sticky
  // heading keeps that heading at the top of the pane.
  useLayoutEffect(() => {
    const pressed = pressedToggle.current;
    if (!pressed) return;
    pressedToggle.current = undefined;
    const viewport = paneViewport();
    const toggle = listRef.current?.querySelector<HTMLElement>(
      `[data-model-toggle="${CSS.escape(pressed.key)}"]`,
    );
    if (viewport && toggle)
      viewport.scrollTop +=
        offsetIn(viewport, toggle) - toggleTop(viewport, toggle, pressed.top);
  });

  // Shows the current model when its provider's list arrives after the pane
  // opened. The user's own scrolling or search always wins.
  useLayoutEffect(() => {
    if (!open || revealed.current) return;
    if (query) {
      revealed.current = true;
      return;
    }
    const option = listRef.current?.querySelector<HTMLElement>(
      '[role="option"][aria-selected="true"]',
    );
    const viewport = paneViewport();
    if (!option || !viewport) return;
    revealed.current = true;
    const top = offsetIn(viewport, option);
    const height = option.offsetHeight;
    if (top >= 0 && top + height <= viewport.clientHeight) return;
    if (viewport.scrollTop > 0) return;
    viewport.scrollTop += top - (viewport.clientHeight - height) / 2;
  });

  // The next page joins before the pane reaches the end of the rows it has,
  // whether a finger, the wheel or the arrow keys scrolled it.
  useEffect(() => {
    const viewport = paneViewport();
    if (!open || !partial || !viewport) return;
    const scroller = viewport;
    function grow() {
      if (
        scroller.scrollTop + scroller.clientHeight <
        scroller.scrollHeight - nearEnd
      )
        return;
      setPaged((prev) =>
        prev.key === pageKey
          ? { key: pageKey, rows: Math.max(prev.rows, cut) + pageRows }
          : prev,
      );
    }
    grow();
    scroller.addEventListener("scroll", grow, { passive: true });
    return () => scroller.removeEventListener("scroll", grow);
  }, [open, partial, cut, pageKey, rootKey, phone]);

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

  function changeOpen(
    next: boolean,
    details?: { reason: string; cancel(): void },
  ) {
    if (saving) return details?.cancel();
    // Escape clears a search before it closes the picker.
    if (!next && details?.reason === "escape-key" && query) {
      details.cancel();
      setQuery("");
      return;
    }
    if (next) {
      setOpened((count) => count + 1);
      setHeldPane(undefined);
      setChecks([]);
      setToggled(noToggles);
      setTab(active.provider);
      setQuery("");
      setError("");
      setPaged({ key: "", rows: pageRows });
      revealed.current = false;
      lastFocus.current = undefined;
      toggledAt.current = { time: -Infinity, x: 0, y: 0 };
    }
    setOpen(next);
  }
  const trigger = (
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
        className={compact ? "hidden" : "@max-[475px]/composer-surface:hidden"}
      />
    </ComposerControl>
  );
  if (phone) {
    return (
      <SnapDrawer
        single
        title="Choose model"
        trigger={trigger}
        open={open}
        onOpen={() => changeOpen(true)}
        onClose={(details) => changeOpen(false, details)}
        initialFocus={isCoarsePointer ? undefined : searchInputRef}
      >
        {pickerContent()}
      </SnapDrawer>
    );
  }
  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverPopup
        ref={attachPopup}
        aria-label="Choose model"
        initialFocus={isCoarsePointer ? popupRef : searchInputRef}
        align="start"
        side="top"
        collisionAvoidance={{ side: "shift", align: "shift" }}
        className="before:hidden"
        padding="none"
        touchBackdrop
      >
        {pickerContent()}
      </PopoverPopup>
    </Popover>
  );

  function pickerContent() {
    return (
      <TooltipProvider>
        <div
          ref={contentRef}
          data-model-picker-content="true"
          onFocus={(e) => {
            const provider = e.target.getAttribute(
              "data-model-picker-provider",
            );
            lastFocus.current =
              e.target === searchInputRef.current
                ? "search"
                : (provider ?? undefined);
          }}
          // Only the header dismisses on drag. A pull at the start of
          // the model list or rail must leave the sheet in place.
          data-base-ui-swipe-ignore={phone || undefined}
          className={cn(
            "relative flex flex-col overflow-hidden",
            phone
              ? "size-full"
              : "max-h-(--available-height) w-[min(26rem,calc(100vw-1.5rem))] bg-muted/40",
          )}
        >
          <Combobox.Root<string>
            key={rootKey}
            inline
            open
            autoHighlight
            items={[
              ...rows.map((row) => row.key),
              ...tabs.flatMap((t) =>
                t.sections.flatMap((s) => [
                  "more:" + s.key,
                  "section:" + s.key,
                ]),
              ),
            ]}
            filteredItems={visible}
            filter={null}
            // Base UI would otherwise fill the query with the selected key,
            // skip the grouped list and highlight the wrong row on open.
            inputValue={query}
            value={activeKey}
            onValueChange={(key, details) => {
              if (!key || details.reason !== "item-press") return;
              const { event } = details;
              // The second press of a double tap or click lands where the
              // first one did. It never undoes a toggle or picks a model.
              // Event times count from the press itself, so a busy main
              // thread cannot stretch the gap between the two.
              const last = toggledAt.current;
              if (
                event instanceof MouseEvent &&
                (event.detail > 1 ||
                  (event.timeStamp - last.time < 400 &&
                    Math.hypot(event.clientX - last.x, event.clientY - last.y) <
                      24))
              )
                return;
              if (key.startsWith("more:") || key.startsWith("section:")) {
                if (event instanceof MouseEvent)
                  toggledAt.current = {
                    time: event.timeStamp,
                    x: event.clientX,
                    y: event.clientY,
                  };
                const viewport = paneViewport();
                const toggle = listRef.current?.querySelector<HTMLElement>(
                  `[data-model-toggle="${CSS.escape(key)}"]`,
                );
                if (viewport && toggle)
                  pressedToggle.current = {
                    key,
                    top: offsetIn(viewport, toggle),
                  };
                revealed.current = true;
                setToggled((prev) => {
                  const next = new Set(prev);
                  if (!next.delete(key)) next.add(key);
                  return next;
                });
              } else void select(key);
            }}
          >
            <div className="block min-w-0 shrink-0 px-3 pt-2.5 max-md:pt-0 max-md:pb-3">
              <div
                className={cn(
                  "relative transition-colors",
                  phone
                    ? "flex items-center rounded-xl bg-muted px-3 focus-within:ring-1 focus-within:ring-ring"
                    : "-translate-y-px border-b border-border/70 pb-1.5 focus-within:border-ring",
                )}
              >
                <label className="block min-w-0 flex-1 cursor-text max-md:flex max-md:items-center">
                  <Search
                    aria-hidden
                    className="pointer-events-none size-4 shrink-0 text-muted-foreground md:absolute md:top-1.5 md:left-0 md:text-muted-foreground/55"
                  />
                  <Combobox.Input
                    ref={searchInputRef}
                    aria-label="Search models"
                    placeholder="Search models…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.nativeEvent.isComposing || e.keyCode === 229) {
                        e.preventBaseUIHandler();
                        return;
                      }
                      if (e.key === "Escape" && !saving) {
                        e.preventDefault();
                        e.preventBaseUIHandler();
                        if (query) setQuery("");
                        else setOpen(false);
                        return;
                      }
                      // Left from an empty search, or Shift+Tab, moves to the
                      // current provider in the rail. Right comes back.
                      if (
                        showRail &&
                        !e.altKey &&
                        !e.ctrlKey &&
                        !e.metaKey &&
                        ((e.key === "ArrowLeft" && !e.shiftKey && !query) ||
                          (e.key === "Tab" && e.shiftKey))
                      ) {
                        const tabButton =
                          railRef.current?.querySelector<HTMLElement>(
                            '[aria-pressed="true"]',
                          ) ?? railRef.current?.querySelector("button");
                        if (tabButton) {
                          e.preventDefault();
                          e.preventBaseUIHandler();
                          tabButton.focus();
                        }
                      }
                    }}
                    className={
                      phone
                        ? "flex min-w-0 flex-1 [&_input]:h-11 [&_input]:ps-2 [&_input]:font-sans [&_input]:text-base"
                        : "flex w-full [&_input]:h-6.5 [&_input]:ps-5 [&_input]:font-sans [&_input]:leading-6.5 pointer-coarse:[&_input]:h-8.5"
                    }
                    render={
                      <Input
                        unstyled
                        size="sm"
                        className="rounded-none bg-transparent text-sm"
                      />
                    }
                  />
                </label>
                {phone && query && (
                  <Button
                    aria-label="Clear model search"
                    size="icon-xl"
                    variant="ghost-muted"
                    className="size-11 -me-3 rounded-full border-0"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setQuery("");
                      focusSearch();
                    }}
                  >
                    <XIcon className="size-4" />
                  </Button>
                )}
              </div>
            </div>
            {/* An explicit height: Base UI measures the popup with its
                  max height set to max-content, where a flexible pane
                  would count for nothing. Notes below the list take their
                  room from it. */}
            <div
              className="flex min-h-0 flex-[0_1_auto] flex-col max-md:flex-1 max-md:border-t max-md:border-border"
              style={
                !phone && (heldPane ?? paneHeight)
                  ? { height: heldPane ?? paneHeight }
                  : undefined
              }
            >
              <div className="flex min-h-0 flex-1">
                {showRail && shown && (
                  <ProviderRail
                    tabs={tabs}
                    selected={shown.provider}
                    railRef={railRef}
                    tooltips={!isCoarsePointer}
                    onSelect={(provider) => {
                      // The open provider's tab returns to the top of its
                      // list, past a long connection scrolled far down.
                      const viewport = paneViewport();
                      if (provider === shown.provider && viewport)
                        viewport.scrollTop = 0;
                      setTab(provider);
                      setError("");
                    }}
                    onFocusSearch={focusSearch}
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  {!searching && shown && (
                    <div className="flex min-h-8 shrink-0 items-center gap-1.5 px-3 pt-1 text-xs font-medium text-muted-foreground">
                      <ProviderModelIcon
                        provider={shown.provider}
                        className="size-3.5"
                      />
                      <span className="min-w-0 wrap-break-word">
                        {providers[shown.provider].name}
                      </span>
                    </div>
                  )}
                  <ScrollArea
                    observeContent
                    scrollbarGutter
                    // A fade would dim the connection heading held at the top.
                    scrollFade={!sectioned}
                    focusRing={false}
                    className={cn(
                      // Touch scrolls the pane only up and down: a sideways
                      // swipe never pans it or reaches the browser's back
                      // gesture. The viewport sets its own touch-action.
                      "min-h-0 flex-1 touch-pan-y [&>[data-slot=scroll-area-viewport]]:touch-pan-y [&>[data-slot=scroll-area-viewport]]:overflow-x-hidden",
                      // Keys scroll rows clear of the held heading.
                      sectioned &&
                        "[&>[data-slot=scroll-area-viewport]]:scroll-pt-9 pointer-coarse:[&>[data-slot=scroll-area-viewport]]:scroll-pt-12",
                    )}
                  >
                    <Combobox.List
                      ref={listRef}
                      aria-label="Models"
                      className="not-empty:scroll-py-1 not-empty:p-1"
                    >
                      {searching
                        ? found.slice(0, visible.length).map((row) => {
                            const twin = foundTwins.has(
                              row.place + "\n" + displayName(row.provider, row),
                            );
                            return (
                              <ModelListRow
                                key={row.key}
                                row={row}
                                selected={row.key === activeKey}
                                disabled={saving}
                                detail={
                                  twin
                                    ? `${row.place} · ${shortId(row)}`
                                    : row.place
                                }
                                layout={twin ? "stack" : "wrap"}
                                // One flat list: OpenRouter's own row and
                                // OpenCode's OpenRouter row must not sound
                                // the same.
                                spoken={row.place}
                              />
                            );
                          })
                        : pageBlocks.map(({ section, entries, twins }) => (
                            <Combobox.Group
                              key={section.key}
                              aria-label={section.name}
                              data-model-section={section.key}
                              className="not-first:mt-1"
                            >
                              {entries.map((entry) => {
                                if (entry.kind !== "row")
                                  return (
                                    <ToggleRow
                                      key={entry.key}
                                      entry={entry}
                                      label={
                                        entry.kind === "section"
                                          ? section.label
                                          : section.name
                                      }
                                      disabled={saving}
                                    />
                                  );
                                const { row } = entry;
                                const twin = twins.has(
                                  displayName(row.provider, row),
                                );
                                const showId =
                                  !!row.name &&
                                  (twin || !sameAsId(row.name, row.id));
                                return (
                                  <ModelListRow
                                    key={entry.key}
                                    row={row}
                                    selected={entry.key === activeKey}
                                    disabled={saving}
                                    detail={showId ? shortId(row) : undefined}
                                    layout={twin ? "stack" : "fit"}
                                    // The pane and group name the rest.
                                    spoken={row.source}
                                  />
                                );
                              })}
                            </Combobox.Group>
                          ))}
                    </Combobox.List>
                    {!searching && shown?.status === "checking" ? (
                      <p className="flex flex-col items-center gap-2 px-3 py-6 text-center text-sm text-muted-foreground">
                        <Spinner size="md" aria-hidden role="presentation" />
                        Checking {providers[shown.provider].name}…
                      </p>
                    ) : (
                      message && (
                        <p
                          role="status"
                          className="px-3 py-4 text-center text-sm text-muted-foreground"
                        >
                          {message}
                        </p>
                      )
                    )}
                  </ScrollArea>
                </div>
              </div>
              {error && (
                <p
                  role="alert"
                  className="shrink-0 px-3 py-2 text-xs text-destructive"
                >
                  {error}
                </p>
              )}
              {failed.length > 0 && (
                <p
                  role="status"
                  className="shrink-0 px-3 py-2 text-xs text-muted-foreground"
                >
                  Couldn’t check {failed.join(", ")}.
                </p>
              )}
            </div>
          </Combobox.Root>
          <div className="mt-auto flex shrink-0 items-center gap-2 border-t border-border/70 p-1">
            <Button
              type="button"
              size="sm"
              variant="ghost-muted"
              disabled={saving}
              className="pointer-coarse:min-h-11"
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
      </TooltipProvider>
    );
  }
}
