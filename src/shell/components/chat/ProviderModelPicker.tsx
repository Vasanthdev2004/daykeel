/* Adapted from apps/web/src/components/chat/{ProviderModelPicker,
   ModelPickerContent,ModelListRow}.tsx and components/ui/combobox.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Search, Settings2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  apiIds,
  cliIds,
  providers,
  validModel,
  type CliId,
  type CliStatus,
  type Provider,
  type ProviderState,
  type Selection,
} from "@/lib/providers";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { providerRequest } from "../settings/ProviderAuthenticationSection";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { Spinner } from "../ui/spinner";
import { ComposerControl } from "./ComposerControl";
import { ProviderModelIcon } from "./ProviderModelIcon";

type CheckResult = { provider: CliId; status: CliStatus | null };

function modelKey({ provider, model }: Selection) {
  return `model:${provider.length}:${provider}${model}`;
}

function availableModels(state: ProviderState, checks: CheckResult[]) {
  const rows: Selection[] = [];
  function add(provider: Provider, models: string[]) {
    const saved = state.models[provider];
    // OpenCode accepts only models explicitly reported by this connection.
    const candidates =
      saved && provider !== "opencode" ? [saved, ...models] : models;
    for (const model of new Set(candidates)) {
      if (validModel(model)) rows.push({ provider, model });
    }
  }
  // API catalogs and credentials stay in Settings. No remote requests on open.
  if (state.local) {
    for (const provider of apiIds) {
      if (state.keys[provider]) add(provider, providers[provider].models);
    }
    for (const { provider, status } of checks) {
      if (status?.connected) add(provider, status.models);
    }
  }
  return rows;
}

function ModelListRow({
  row,
  selected,
  disabled,
}: {
  row: Selection;
  selected: boolean;
  disabled: boolean;
}) {
  const name = providers[row.provider].name;
  return (
    <Combobox.Item
      value={modelKey(row)}
      disabled={disabled}
      aria-label={`${row.model}, ${name}`}
      data-slot="combobox-item"
      className="group relative flex min-h-9 w-full min-w-0 cursor-pointer items-center rounded-sm px-2 py-1 outline-none not-data-disabled:hover:bg-foreground/[0.09] data-disabled:pointer-events-none data-disabled:opacity-64 data-highlighted:bg-foreground/[0.09] data-highlighted:text-accent-foreground sm:min-h-7 forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]!"
    >
      <div
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
        data-slot="combobox-item-content"
      >
        <ProviderModelIcon provider={row.provider} />
        <span
          className="min-w-0 truncate text-sm font-normal leading-snug"
          title={row.model}
        >
          {row.model}
        </span>
        {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
          {name}
        </span>
      </div>
    </Combobox.Item>
  );
}

export function ProviderModelPicker({
  state,
  onChange,
  onProviders,
}: {
  state: ProviderState;
  onChange: (next: ProviderState) => void;
  onProviders: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchHeight, setSearchHeight] = useState<number>();
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const isCoarsePointer = useMediaQuery({ pointer: "coarse" });
  const { active } = state;

  useEffect(() => {
    if (!open || !state.local || state.platform) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Append completed checks so a slow CLI never reorders a row under the pointer.
    cliIds.forEach(async (provider) => {
      const status: CliStatus | null = await providerRequest(
        { action: "status", provider },
        signal,
      )
        .then((response) => response.json())
        .catch(() => null);
      if (!signal.aborted) setChecks((prev) => [...prev, { provider, status }]);
    });
    return () => controller.abort();
  }, [open, state.local, state.platform]);

  const rows = availableModels(state, checks);
  const search = query.trim().toLowerCase();
  const matches = rows.filter(({ provider, model }) =>
    `${providers[provider].name} ${model}`.toLowerCase().includes(search),
  );
  const checking =
    state.local && !state.platform && checks.length < cliIds.length;
  const failed = checks
    .filter(({ status }) => !status)
    .map(({ provider }) => providers[provider].name);
  const activeKey = modelKey(active);

  async function select(key: string) {
    const selection = matches.find((row) => modelKey(row) === key);
    if (!selection || saving || !open) return;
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
          setQuery("");
          setError("");
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <ComposerControl
            type="button"
            aria-label={"Choose provider and model · " + active.model}
            size="xs"
            data-chat-provider-model-picker="true"
            title={`${providers[active.provider].name} · ${active.model}`}
            className="min-w-0 max-w-48 shrink justify-between whitespace-nowrap data-popup-open:bg-accent @max-[475px]/composer-surface:min-w-8"
          />
        }
      >
        <span data-chat-provider-model-picker-icon className="contents">
          <ProviderModelIcon provider={active.provider} className="mx-0!" />
        </span>
        <span
          data-chat-provider-model-picker-label
          className="truncate @max-[475px]/composer-surface:hidden"
        >
          {active.model}
        </span>
        <ChevronDown
          data-composer-control-chevron
          className="@max-[475px]/composer-surface:hidden"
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
            items={rows.map(modelKey)}
            filteredItems={matches.map(modelKey)}
            filter={null}
            value={activeKey}
            onValueChange={(key, details) => {
              if (key && details.reason === "item-press") void select(key);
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
            <ScrollArea
              observeContent
              scrollbarGutter
              scrollFade
              focusRing={false}
              className="h-auto max-h-60"
            >
              <Combobox.List
                aria-label="Models"
                className="not-empty:scroll-py-1 not-empty:p-1"
              >
                {matches.map((row) => (
                  <ModelListRow
                    key={modelKey(row)}
                    row={row}
                    selected={modelKey(row) === activeKey}
                    disabled={saving}
                  />
                ))}
              </Combobox.List>
            </ScrollArea>
            {!matches.length && !checking && (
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
