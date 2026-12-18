/* Adapted from apps/web/src/components/settings/ProviderInstanceCard.tsx
   and ProviderModelsSection.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { ProviderModelIcon } from "../chat/ProviderModelIcon";
import { useState } from "react";
import { KeyRound, TerminalSquare, RefreshCw } from "lucide-react";
import {
  apiIds,
  cliIds,
  isCli,
  providers,
  validModel,
  type Provider,
  type ProviderState,
  type CliStatus,
} from "@/lib/providers";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Badge } from "../ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
} from "../ui/select";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import {
  ApiCredentials,
  ProviderAuthenticationSection,
  providerRequest,
} from "./ProviderAuthenticationSection";

type Props = { state: ProviderState; onChange: (s: ProviderState) => void };
const custom = "__custom__";
const choices = (mobile: boolean) =>
  [...(mobile ? [] : cliIds), ...apiIds].map((value) => ({
    value,
    label: providers[value].name,
  }));

export function ProviderSettingsPanel({ state, onChange }: Props) {
  const active = state.active;
  const mobile = state.platform === "mobile";
  const [id, select] = useState<Provider>(active.provider);
  const [busy, setBusy] = useState(false);
  if (!state.local)
    return (
      <SettingsSection title="Providers">
        <SettingsRow
          title={
            state.platform === "offline"
              ? "Working offline"
              : "Local access required"
          }
          description={
            state.platform === "offline"
              ? "Reconnect to the local app and reload to use your saved providers."
              : "Open Daykeel on localhost to configure keys and terminal sign-ins."
          }
        />
      </SettingsSection>
    );
  return (
    <div className="space-y-6">
      <SettingsSection title="Layout generation">
        <div
          data-slot="settings-row"
          className="flex min-w-0 items-center gap-3 px-3 py-3 sm:px-4"
        >
          <ProviderModelIcon provider={active.provider} className="size-5" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-foreground">
              {providers[active.provider].name}
            </div>
            <div
              className="mt-0.5 text-xs text-muted-foreground wrap-anywhere"
              role="status"
            >
              {active.model}
            </div>
          </div>
          <Badge variant="secondary" className="text-xs">
            {mobile && !Object.keys(state.keys).length
              ? "Key required"
              : "Active model"}
          </Badge>
        </div>
        <SettingsRow
          title="Configure provider"
          description="Choose a connection to edit. The active model stays in use until you apply a change."
          control={
            <Select<Provider>
              items={choices(mobile)}
              value={id}
              disabled={busy}
              onValueChange={(value) => {
                if (value) select(value);
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Provider"
                className="w-full @min-[32rem]/settings-row:w-52"
              >
                <ProviderModelIcon provider={id} />
                <SelectValue />
              </SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>
                {!mobile && (
                  <SelectGroup>
                    <SelectGroupLabel>Sign in</SelectGroupLabel>
                    {cliIds.map((p) => (
                      <SelectItem key={p} value={p}>
                        <span className="inline-flex items-center gap-2">
                          <ProviderModelIcon provider={p} />
                          {providers[p].name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                <SelectGroup>
                  <SelectGroupLabel>API keys</SelectGroupLabel>
                  {apiIds.map((p) => (
                    <SelectItem key={p} value={p}>
                      <span className="inline-flex items-center gap-2">
                        <ProviderModelIcon provider={p} />
                        {providers[p].name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectPopup>
            </Select>
          }
        />
      </SettingsSection>
      <ConnectionEditor
        key={id}
        state={state}
        id={id}
        onChange={onChange}
        busy={busy}
        setBusy={setBusy}
      />
    </div>
  );
}

function ConnectionEditor({
  id,
  state,
  onChange,
  busy,
  setBusy,
}: Props & { id: Provider; busy: boolean; setBusy: (v: boolean) => void }) {
  const [key, setKey] = useState("");
  const [connected, setConnected] = useState(false);
  const [models, setModels] = useState(providers[id].models);
  const [connections, setConnections] = useState<
    NonNullable<CliStatus["connections"]>
  >([]);
  const [selected, pick] = useState(state.models[id] ?? models[0] ?? "");
  const [customId, setCustom] = useState("");
  const [filter, setFilter] = useState("");
  const [message, notify] = useState("");
  const [error, report] = useState("");
  const model = selected === custom ? customId.trim() : selected;
  const source = isCli(id) ? undefined : state.keys[id];
  const unchanged =
    state.active.provider === id && state.active.model === model && !key.trim();
  const canUse = isCli(id) ? connected : !!(source || key.trim());
  const canSubmit =
    !busy &&
    !unchanged &&
    canUse &&
    validModel(model) &&
    (id !== "opencode" || models.includes(model));
  const integration =
    id === "opencode" && connections.length > 1 ? selected.split("/")[0] : "";
  const available = integration
    ? models.filter((m) => m.startsWith(integration + "/"))
    : models;
  const items = Array.from(
    new Set([
      ...available,
      ...(selected && selected !== custom ? [selected] : []),
    ]),
  )
    .filter(
      (value) =>
        value === selected ||
        value.toLowerCase().includes(filter.toLowerCase()),
    )
    .map((value) => ({ label: value, value }));
  if (id !== "opencode")
    items.push({ label: "Custom model ID…", value: custom });
  function status(info: CliStatus) {
    setConnected(info.connected);
    setConnections(info.connections ?? []);
    setFilter("");
    if (info.models.length || id === "opencode") {
      setModels(info.models);
      pick((current) =>
        current &&
        (info.models.includes(current) ||
          current === custom ||
          (state.models[id] === current && id !== "opencode"))
          ? current
          : (info.models[0] ?? ""),
      );
    }
  }
  async function submit(action: "models" | "select" | "remove") {
    setBusy(true);
    notify("");
    report("");
    try {
      const response = await providerRequest({
        provider: id,
        action,
        ...(action === "select" ? { model } : {}),
        ...(key.trim() && action !== "remove" ? { key: key.trim() } : {}),
      });
      const result = await response.json();
      if (action === "models") {
        setModels(result.models);
        if (!result.models.includes(selected)) pick(result.models[0]);
        setFilter("");
        notify(
          "Loaded " +
            result.models.length +
            " models. Select a chat model to continue.",
        );
      } else {
        setKey("");
        onChange(result);
        notify(
          action === "remove"
            ? "Saved key removed."
            : "Using " + providers[id].name + " for new questions.",
        );
      }
    } catch (e) {
      report(e instanceof Error ? e.message : "Couldn’t save this connection.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) void submit("select");
      }}
    >
      <SettingsSection
        title={providers[id].name}
        icon={<ProviderModelIcon provider={id} />}
        headerAction={
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            {isCli(id) ? (
              <>
                <TerminalSquare className="size-3.5" /> Terminal
              </>
            ) : (
              <>
                <KeyRound className="size-3.5" /> API key
              </>
            )}
          </span>
        }
        description={
          isCli(id)
            ? "This session is shared with your terminal. Provider usage limits apply." +
              (id === "opencode"
                ? " OpenCode can retain local session history."
                : "")
            : "The provider receives your question and layout IDs. Samples include dates and lock state. API charges may apply."
        }
      >
        {isCli(id) ? (
          <ProviderAuthenticationSection
            id={id}
            terminal={state.terminal}
            update={status}
            disabled={busy}
          />
        ) : (
          <ApiCredentials
            mobile={state.platform === "mobile"}
            source={source}
            value={key}
            setValue={(v) => {
              setKey(v);
              notify("");
              report("");
            }}
            disabled={busy}
            remove={() => void submit("remove")}
          />
        )}
        {integration && (
          <SettingsRow
            title="Connected provider"
            description="Choose which OpenCode models to show."
            control={
              <Select<string>
                items={connections}
                value={integration}
                disabled={busy}
                onValueChange={(value) => {
                  if (!value) return;
                  const first = models.find((m) => m.startsWith(value + "/"));
                  if (!first) return;
                  const saved = state.models.opencode;
                  pick(
                    saved?.startsWith(value + "/") && models.includes(saved)
                      ? saved
                      : first,
                  );
                  setFilter("");
                  notify("");
                  report("");
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Connected provider"
                  className="w-full @min-[32rem]/settings-row:w-52"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {connections.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
        )}
        <SettingsRow
          title="Model"
          description={
            id === "opencode"
              ? "Models from your connected OpenCode accounts."
              : isCli(id)
                ? "Choose a CLI model or enter its exact ID."
                : "Choose a preset, load the provider’s list or enter a model ID."
          }
        >
          <div className="flex min-w-0 flex-col gap-2 py-2">
            {available.length > 8 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Input
                  dir="auto"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && filter) {
                      event.stopPropagation();
                      setFilter("");
                    }
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  placeholder="Filter models"
                  aria-label="Filter models"
                  size="sm"
                  className="w-56 max-w-full"
                  spellCheck={false}
                />
                <span className="text-xs text-muted-foreground">
                  {available.length} models
                </span>
              </div>
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Select<string>
                items={items}
                disabled={busy || !items.length}
                value={selected || null}
                onValueChange={(value) => {
                  if (value) {
                    pick(value);
                    notify("");
                    report("");
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Model"
                  className="min-w-0 flex-1 basis-36"
                  size="sm"
                >
                  <SelectValue placeholder="Connect a provider to see its models" />
                </SelectTrigger>
                <SelectPopup
                  alignItemWithTrigger={false}
                  className="max-h-72 max-w-[min(90vw,var(--anchor-width))]"
                >
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      <span className="block truncate">{item.label}</span>
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              {!isCli(id) && (
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={busy || !canUse}
                  onClick={() => void submit("models")}
                >
                  <RefreshCw className="size-3.5" />
                  Load models
                </Button>
              )}
            </div>
            {selected === custom && (
              <Input
                aria-label="Custom model ID"
                size="sm"
                maxLength={150}
                placeholder="Enter the exact model ID"
                value={customId}
                disabled={busy}
                onChange={(e) => setCustom(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </div>
        </SettingsRow>
        <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-3 sm:px-4">
          <div className="min-w-0 flex-1 basis-36 text-xs text-muted-foreground empty:hidden">
            {message && <p role="status">{message}</p>}
            {error && (
              <p role="alert" className="text-destructive-foreground">
                {error}
              </p>
            )}
            {!message && !error && unchanged && <span>Current model</span>}
          </div>
          <Button type="submit" size="sm" disabled={!canSubmit}>
            {busy && <Spinner />}
            {key.trim() ? "Save key and use model" : "Use model"}
          </Button>
        </div>
      </SettingsSection>
    </form>
  );
}
