/* Adapted from T3 Tools Inc. chat/ComposerControlsBar, ProviderModelPicker and ComposerPrimaryActions
   @ 0cf50e1. MIT, see LICENSE.shell. */
import {
  ArrowUp,
  SlidersHorizontal,
  CircleAlert,
  CircleCheck,
  Search,
  ReceiptText,
  FileUp,
  CalendarDays,
  LayoutDashboard,
  ChevronsUpDown,
  FolderOpen,
  Info,
  Square,
  SquarePen,
  Smartphone,
  Monitor,
} from "lucide-react";
import {
  ComposerSurface,
  composerMainSurfaceClassName,
} from "./ComposerSurface";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";
import { Button } from "../ui/button";
import { ChoiceMenu } from "../ui/choices";
import {
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "../ui/popover";
import { MenuSeparator, MenuItem } from "../ui/menu";
import { useWork, type Notice } from "@/components/context";
import { accountId, accountName, accounts } from "@/lib/accounts";
import { ComposerBanner } from "./ComposerBanner";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { MorphingActions } from "./MorphingActions";
import { PromptInputTextarea, PromptSuggestions } from "./PromptInput";
import { Kbd } from "../ui/kbd";
import { useRef, useState } from "react";
import { providers, type ProviderState } from "@/lib/providers";
import { useActiveModelLabel } from "@/shell/hooks/useCliCatalogs";
import { voiceProvider } from "@/lib/voice";
import {
  useVoiceInput,
  useVoiceSupport,
  voiceMessage,
} from "@/components/use-voice-input";
import { layerOpen, usePushToTalk } from "@/components/use-push-to-talk";
import {
  ComposerSpeechButton,
  ComposerSpeechNotice,
} from "./ComposerSpeechButton";
import { ProviderModelIcon } from "./ProviderModelIcon";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { LiveActivityRow, type StreamProgress } from "./LiveActivityRow";
import type { Decision, Workspace } from "@/lib/tools";

const maxQuestion = 500;

export function ChatComposer({
  chat,
  sharingTotals,
  t,
  w,
  providerState,
  inputRef,
  onProviderChange,
  onProviders,
  value,
  change,
  send,
  waiting,
  streamProgress,
  onStop,
  onCommands,
  onDevices,
  deviceLabel,
  saving,
  onCompose,
  message,
  onDismiss,
  retry,
  edit,
  add,
  manage,
  select,
  suggestions,
  onNew,
  enterToSend,
  voiceAutoSend,
}: {
  t: Decision;
  chat?: boolean;
  sharingTotals?: boolean;
  w: Workspace;
  providerState: ProviderState;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onProviderChange: (next: ProviderState) => void;
  onProviders: () => void;
  value: string;
  change: (q: string) => void;
  send: (q: string) => void;
  waiting: boolean;
  streamProgress?: StreamProgress;
  onStop: () => void;
  onCommands: () => void;
  onDevices?: () => void;
  deviceLabel?: string;
  saving?: boolean;
  onCompose: () => void;
  message: Notice;
  onDismiss?: () => void;
  retry?: () => void;
  edit: () => void;
  add: () => void;
  manage: (initial: string) => void;
  select: (t: Decision) => void;
  suggestions: string[];
  onNew: () => void;
  enterToSend: boolean;
  voiceAutoSend: boolean;
}) {
  // The post-interrupt guard prevents a second click from immediately resubmitting.
  const { book, chooseAccount, openAccounts, preferences } = useWork();
  const lastStop = useRef(0);
  const narrow = useMediaQuery("max-md");
  const [editing, setEditing] = useState(false);
  const personal = w.ledger.space === "Personal";
  const modelLabel = useActiveModelLabel(providerState);
  // Spaces alone keep it compact, so the one a held Space types before
  // push-to-talk takes over doesn't resize the composer.
  const compact =
    narrow &&
    /^ *$/.test(value) &&
    !waiting &&
    providerState.platform !== "offline";
  const voiceSupported = useVoiceSupport();
  const voiceShown =
    voiceSupported &&
    providerState.platform !== "mobile" &&
    providerState.platform !== "linked" &&
    providerState.platform !== "offline";
  const voice = useVoiceInput(providerState.active, inputRef, insert, waiting);
  const unavailable = voiceProvider(providerState.active.provider)
    ? undefined
    : "Voice needs Codex or an OpenAI, Groq, Mistral, xAI, OpenRouter or Gemini key";
  // Phones and touch-only tablets keep Space for typing.
  const keyboard = useMediaQuery("(any-pointer: fine)");
  const holdToTalk = voiceShown && keyboard && preferences.holdToTalk;
  usePushToTalk({
    enabled: holdToTalk,
    unavailable: !!unavailable,
    field: inputRef,
    voice,
    restore: change,
  });
  const listening =
    voice.state.phase !== "idle" && voice.state.phase !== "error";
  const voiceError = voice.state.phase === "error" ? voice.state.error : null;
  // Like T3's mobile ThreadComposer, the editor can stay one line while focus
  // reveals the surrounding controls. Keep disclosures visible during dictation
  // and whenever automatic sharing of financial totals is enabled.
  const collapsed = compact && !editing;
  const showContext =
    !collapsed || listening || saving || (chat && sharingTotals);
  function settleFocus({
    currentTarget,
  }: React.SyntheticEvent<HTMLDivElement>) {
    if (!editing) return;
    // A picker moves focus into a portal, and sending or dismissing a notice
    // removes its button without a blur event. Check after the interaction.
    requestAnimationFrame(() => {
      if (
        !currentTarget.matches(":focus-within") &&
        !currentTarget.querySelector('[aria-expanded="true"]')
      )
        setEditing(false);
    });
  }
  // A misheard amount must be read before it goes anywhere, so a transcript
  // only fills the editor unless sending after speaking is turned on.
  function insert(text: string) {
    const field = inputRef.current;
    const current = field?.value ?? value;
    const joined = !current.trim()
      ? text
      : current + (/\s$/.test(current) ? "" : " ") + text;
    const next = joined.slice(0, maxQuestion);
    change(next);
    // A dialog, menu or picker opened meanwhile keeps focus, and the
    // transcript waits in the draft rather than sending unseen behind it.
    if (layerOpen()) return;
    requestAnimationFrame(() => {
      field?.focus({ preventScroll: true });
      field?.setSelectionRange(next.length, next.length);
    });
    if (voiceAutoSend && next === joined) send(next);
  }
  function submit(q: string) {
    if (!listening) send(q);
  }
  const counter = value.length >= 440 && (
    <span className="tabular-nums" aria-live="polite">
      {value.length} / {maxQuestion}
    </span>
  );
  const assumptions = (
    <ComposerControl
      size="xs"
      className="max-sm:h-9 max-sm:min-w-11 max-sm:px-1 max-sm:text-xs max-sm:@max-[340px]/composer-surface:px-0"
      onClick={edit}
      aria-label="Edit assumptions"
    >
      <ComposerControlIcon
        icon={SlidersHorizontal}
        size="xs"
        className="max-sm:size-3.5"
      />
      {(!narrow || (!personal && !counter)) && (
        <span
          data-composer-control-label
          className="@max-[275px]/composer-surface:hidden"
        >
          Assumptions
        </span>
      )}
    </ComposerControl>
  );
  const decisions = (
    <ChoiceMenu
      side="top"
      value={t.id}
      items={w.tools.map((d) => ({ value: d.id, label: d.name }))}
      onChange={(id) => {
        const decision = w.tools.find((d) => d.id === id);
        if (decision) select(decision);
      }}
      trigger={
        <ComposerControl
          size="xs"
          aria-label={"Switch decision · " + t.name}
          className="min-w-8 max-w-48 shrink data-popup-open:bg-accent max-sm:h-9 max-sm:min-w-11 max-sm:px-1 max-sm:text-xs"
        >
          <span
            data-composer-control-label
            className="truncate @max-[420px]/composer-surface:hidden"
          >
            {t.name}
          </span>
          <FolderOpen className="size-4 @min-[420px]/composer-surface:hidden" />
          {narrow && !personal && (
            <span className="@max-[350px]/composer-surface:hidden @min-[420px]/composer-surface:hidden">
              Decision
            </span>
          )}
          <ChevronsUpDown className="size-3.5 @max-[420px]/composer-surface:hidden" />
        </ComposerControl>
      }
    >
      <MenuItem onClick={onNew}>
        <SquarePen /> New decision
      </MenuItem>
    </ChoiceMenu>
  );
  return (
    <div className="relative shrink-0 px-(--workspace-gutter) pb-3 pt-1 max-md:pb-1">
      <ComposerSurface.Shell
        contextRow
        onFocus={({ target }) => {
          if (target.matches("textarea")) setEditing(true);
        }}
        onBlur={settleFocus}
        onClickCapture={settleFocus}
      >
        {voiceShown && (
          <ComposerSpeechNotice
            state={voice.state}
            message={
              voiceError === "unsupported" && unavailable
                ? unavailable
                : voiceError
                  ? voiceMessage(voiceError, providerState.active)
                  : ""
            }
            provider={providers[providerState.active.provider].name}
            settings={voiceError === "signin" || voiceError === "unsupported"}
            release={
              voiceAutoSend
                ? "Release Space to send"
                : "Release Space to transcribe"
            }
            subscribe={voice.subscribe}
            onRetry={voice.start}
            onSettings={() => {
              voice.cancel();
              onProviders();
            }}
            onCancel={voice.cancel}
          />
        )}
        {!collapsed && !message && !waiting && (
          <PromptSuggestions
            suggestions={suggestions}
            value={value}
            send={submit}
          />
        )}
        {(message || waiting) && (
          <ComposerBanner.Dock>
            <ComposerBanner.Root
              className="flex-1"
              variant={
                waiting
                  ? "default"
                  : retry
                    ? "error"
                    : typeof message === "string"
                      ? "warning"
                      : "success"
              }
              role={retry ? "alert" : "status"}
            >
              <ComposerBanner.Row>
                <ComposerBanner.Icon>
                  {waiting ? (
                    <ProviderModelIcon
                      provider={providerState.active.provider}
                      className="size-3.5"
                    />
                  ) : typeof message !== "string" ? (
                    <CircleCheck className="size-3.5 text-success-foreground" />
                  ) : (
                    <CircleAlert className="size-3.5" />
                  )}
                </ComposerBanner.Icon>
                <ComposerBanner.Content className="wrap-anywhere">
                  {waiting ? (
                    <LiveActivityRow
                      model={modelLabel}
                      progress={streamProgress}
                    />
                  ) : typeof message === "string" ? (
                    message
                  ) : (
                    message.success
                  )}
                </ComposerBanner.Content>
                <ComposerBanner.Actions>
                  {!waiting && retry && (
                    <>
                      <Button size="xs" variant="ghost" onClick={retry}>
                        Retry
                      </Button>
                      <Button size="xs" variant="ghost" onClick={onProviders}>
                        Providers
                      </Button>
                    </>
                  )}
                  {!waiting && onDismiss && (
                    <ComposerBanner.Dismiss
                      aria-label="Dismiss message"
                      onClick={onDismiss}
                    />
                  )}
                </ComposerBanner.Actions>
              </ComposerBanner.Row>
            </ComposerBanner.Root>
          </ComposerBanner.Dock>
        )}
        <ComposerSurface.Host>
          <form
            aria-busy={waiting}
            data-compact={compact || undefined}
            className={composerMainSurfaceClassName(
              compact ? "flex items-center px-1.5 py-1" : undefined,
            )}
            onSubmit={(e) => {
              e.preventDefault();
              if (Date.now() - lastStop.current > 500) submit(value);
            }}
          >
            <PromptInputTextarea
              chat={chat}
              textareaRef={inputRef}
              compact={compact}
              value={value}
              setValue={change}
              waiting={waiting}
              enterToSend={enterToSend}
              onSubmit={submit}
            />
            <div
              className={
                compact
                  ? "contents"
                  : "flex items-center justify-between gap-1 px-2 pb-2"
              }
            >
              <div
                className={
                  compact ? "contents" : "flex min-w-0 items-center gap-1"
                }
              >
                <MorphingActions>
                  <MenuItem onClick={onNew}>
                    <SquarePen /> New decision
                  </MenuItem>
                  <MenuItem onClick={() => manage("add")}>
                    <ReceiptText />
                    Add transaction
                  </MenuItem>
                  <MenuItem onClick={() => manage("import")}>
                    <FileUp />
                    Import CSV
                  </MenuItem>
                  {onDevices && (
                    <MenuItem onClick={onDevices}>
                      <Smartphone />
                      {deviceLabel}
                    </MenuItem>
                  )}
                  <MenuItem onClick={onCompose}>
                    <LayoutDashboard /> Compose dashboard
                  </MenuItem>
                  {w.ledger.space !== "Personal" && (
                    <MenuItem disabled={w.ledger.renewal} onClick={add}>
                      <ReceiptText />{" "}
                      {w.ledger.renewal ? "Renewal added" : "Add sample bill"}
                    </MenuItem>
                  )}
                  <MenuSeparator />
                  <MenuItem onClick={onCommands}>
                    <Search /> All commands{" "}
                    <Kbd className="ml-auto">Ctrl K</Kbd>
                  </MenuItem>
                </MorphingActions>
                {!narrow && assumptions}
                {!narrow && decisions}
                {providerState.platform === "linked" ? (
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    onClick={onDevices}
                    aria-label="Connected to desktop"
                  >
                    <Monitor />
                    <span className="@max-[335px]/composer-surface:hidden">
                      Desktop
                    </span>
                    <span className="hidden max-w-32 truncate @min-[480px]/composer-surface:inline">
                      {" "}
                      · {modelLabel}
                    </span>
                  </Button>
                ) : providerState.platform === "offline" ? (
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    onClick={() => window.location.reload()}
                  >
                    Offline · Reconnect
                  </Button>
                ) : providerState.platform === "mobile" &&
                  !Object.keys(providerState.keys).length ? (
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    aria-label="Connect AI"
                    onClick={onProviders}
                  >
                    <span className="@max-[335px]/composer-surface:hidden">
                      Connect
                    </span>{" "}
                    AI
                  </Button>
                ) : (
                  <ProviderModelPicker
                    state={providerState}
                    onChange={onProviderChange}
                    onProviders={onProviders}
                    compact={compact}
                  />
                )}
              </div>
              {voiceShown && (
                <ComposerSpeechButton
                  state={voice.state}
                  className="ms-auto max-sm:size-11"
                  unavailable={unavailable}
                  holdToTalk={holdToTalk}
                  onStart={voice.start}
                  onStop={voice.stop}
                />
              )}
              {!compact && (
                <Tooltip key={waiting ? "stop" : "send"}>
                  {waiting ? (
                    <TooltipTrigger
                      render={
                        <Button
                          size="icon"
                          variant="destructive"
                          className="rounded-full"
                          aria-label="Stop generation"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            lastStop.current = Date.now();
                            onStop();
                          }}
                        />
                      }
                    >
                      <Square className="size-2.5 fill-current" />
                    </TooltipTrigger>
                  ) : (
                    <TooltipTrigger
                      render={
                        <Button
                          type="submit"
                          size="icon"
                          className="rounded-full border-transparent bg-message-action text-message-action-foreground hover:bg-message-action-hover disabled:bg-foreground/12 disabled:text-muted-foreground"
                          disabled={!value.trim() || listening}
                          aria-label="Ask"
                        />
                      }
                    >
                      <ArrowUp className="size-4.5" />
                    </TooltipTrigger>
                  )}
                  <TooltipPopup>
                    {waiting
                      ? "Interrupt (Esc)"
                      : enterToSend
                        ? "Submit message (Enter)"
                        : "Submit message (Ctrl Enter)"}
                  </TooltipPopup>
                </Tooltip>
              )}
            </div>
          </form>
        </ComposerSurface.Host>
        <ComposerSurface.ContextStrip
          className={
            showContext
              ? "justify-between gap-1 pt-1 text-xs max-sm:px-0"
              : "hidden"
          }
        >
          <div className="flex min-w-0 items-center gap-1 whitespace-nowrap">
            {narrow && assumptions}
            {narrow && counter}
            {!narrow && !personal && <CalendarDays size={13} />}
            {!narrow && (counter || (!personal && "Mar 2027 · USD"))}
            {personal && !counter && (
              <ChoiceMenu
                value={accountId(w)}
                onChange={chooseAccount}
                side="top"
                items={accounts(book).map((a) => ({
                  value: accountId(a),
                  label: accountName(a) + " · " + a.ledger.accountCurrency,
                }))}
                trigger={
                  <Button
                    variant="ghost-muted"
                    size="xs"
                    className="min-w-0 max-w-52 shrink gap-1 px-1 text-xs tabular-nums max-sm:h-9"
                    aria-label={
                      "Switch account · " +
                      accountName(w) +
                      " · " +
                      w.ledger.accountCurrency
                    }
                  >
                    <span className="truncate">{accountName(w)}</span>
                    <span className="shrink-0 @max-[370px]/composer-surface:hidden">
                      · {w.ledger.accountCurrency}
                    </span>
                    <ChevronsUpDown className="size-3.5 shrink-0" />
                  </Button>
                }
              >
                <MenuItem onClick={() => openAccounts()}>
                  Manage accounts
                </MenuItem>
                <MenuItem onClick={() => openAccounts("reconcile")}>
                  Reconcile statement
                </MenuItem>
              </ChoiceMenu>
            )}
            {narrow && decisions}
          </div>
          {providerState.platform === "offline" ? (
            <span>Local calculations only</span>
          ) : !chat && providerState.platform === "linked" ? (
            <span>{saving ? "Saving to desktop…" : "Saved on desktop"}</span>
          ) : (
            <SharingDetails
              chat={chat}
              sharingTotals={sharingTotals}
              personal={personal}
            />
          )}
        </ComposerSurface.ContextStrip>
      </ComposerSurface.Shell>
    </div>
  );
}

function SharingDetails({
  chat,
  sharingTotals,
  personal,
}: {
  chat?: boolean;
  sharingTotals?: boolean;
  personal: boolean;
}) {
  const summary = chat
    ? sharingTotals
      ? "Sends question, recent turns + totals"
      : "Sends question + recent turns"
    : personal
      ? "Sends prompt + layout"
      : "Sends prompt, dates + layout";
  const shortSummary = chat
    ? sharingTotals
      ? "totals too"
      : "text + history"
    : personal
      ? "text + layout"
      : "text + dates";
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost-muted"
            size="xs"
            className="gap-1.5 px-1 text-xs font-normal max-sm:h-9 @max-[340px]/composer-surface:ps-0"
          />
        }
      >
        <span className="sr-only">What gets sent · </span>
        <span className="@max-[480px]/composer-surface:hidden">{summary}</span>
        <span className="@min-[480px]/composer-surface:hidden">
          Sends {shortSummary}
        </span>
        <Info className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" width="md" touchBackdrop>
        <PopoverTitle>What gets sent</PopoverTitle>
        <div className="mt-2 space-y-2 text-sm leading-5 text-muted-foreground">
          {chat ? (
            <>
              <p>
                Your AI provider receives your question, today’s date, the type
                of workspace and up to six recent exchanges, including tool
                choices.
              </p>
              <p>
                {sharingTotals
                  ? "Automatic sharing is on. Follow-ups can include dates, balances, cash flow totals and your reserve."
                  : "Calculation results stay on your device unless you choose to share them."}
              </p>
            </>
          ) : (
            <>
              <p>
                Your AI provider receives your prompt and references to the
                current layout, when available.
                {personal
                  ? " Daykeel sends “Personal” as the workspace type. Your workspace name stays private."
                  : " It also sends the sample purchase and invoice dates and whether the purchase date is locked."}
              </p>
              <p>
                Questions passed to Ask Daykeel can include recent exchanges.
              </p>
            </>
          )}
          <p>
            Daykeel doesn’t attach your ledger. Anything you type is part of the
            question.
          </p>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
