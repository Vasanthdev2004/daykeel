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
  Ellipsis,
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
import { MenuSeparator, MenuItem } from "../ui/menu";
import { useWork, type Notice } from "@/components/context";
import { accountId, accountName, accounts } from "@/lib/accounts";
import { ComposerBanner } from "./ComposerBanner";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { MorphingActions } from "./MorphingActions";
import { PromptInputTextarea, PromptSuggestions } from "./PromptInput";
import { Kbd } from "../ui/kbd";
import { useRef } from "react";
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
  const narrow = useMediaQuery({ max: 500 });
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
  return (
    <div className="relative shrink-0 px-(--workspace-gutter) pb-3 pt-1">
      <ComposerSurface.Shell contextRow>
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
        {!message && !waiting && (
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
                <ComposerControl
                  size="xs"
                  className={compact ? "size-11 px-0" : undefined}
                  onClick={edit}
                  aria-label="Edit assumptions"
                >
                  <ComposerControlIcon
                    icon={SlidersHorizontal}
                    size={compact ? "sm" : "xs"}
                    className={compact ? "size-4" : undefined}
                  />
                  <span
                    data-composer-control-label
                    className={
                      compact
                        ? "hidden"
                        : "@max-[275px]/composer-surface:hidden"
                    }
                  >
                    Assumptions
                  </span>
                </ComposerControl>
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
                      className={
                        compact
                          ? "size-11 px-0"
                          : "min-w-0 max-w-48 shrink data-popup-open:bg-accent @max-[400px]/composer-surface:min-w-8"
                      }
                    >
                      <span
                        data-composer-control-label
                        className={
                          compact
                            ? "hidden"
                            : "truncate @max-[400px]/composer-surface:hidden"
                        }
                      >
                        {t.name}
                      </span>
                      <ChevronsUpDown
                        data-composer-control-chevron
                        className={
                          compact
                            ? "hidden"
                            : "@max-[400px]/composer-surface:hidden"
                        }
                      />
                      <ComposerControlIcon
                        icon={Ellipsis}
                        size="sm"
                        className={
                          compact
                            ? "size-4"
                            : "@min-[400px]/composer-surface:hidden"
                        }
                      />
                    </ComposerControl>
                  }
                >
                  <MenuItem onClick={onNew}>
                    <SquarePen /> New decision
                  </MenuItem>
                </ChoiceMenu>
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
                  compact={compact}
                  className="ms-auto"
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
                        <button
                          type="button"
                          className={
                            "flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-destructive/90 text-white shadow-xs shadow-destructive/24 inset-shadow-control-highlight transition-colors duration-150 hover:bg-destructive active:inset-shadow-control-pressed active:shadow-none disabled:cursor-default disabled:opacity-64 disabled:hover:bg-destructive/90 [&_svg]:pointer-events-none" +
                            " size-9 sm:size-8"
                          }
                          aria-label="Stop generation"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            lastStop.current = Date.now();
                            onStop();
                          }}
                        />
                      }
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <rect x="2" y="2" width="8" height="8" rx="1.5" />
                      </svg>
                    </TooltipTrigger>
                  ) : (
                    <TooltipTrigger
                      render={
                        <button
                          type="submit"
                          className="relative isolate flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full shadow-xs transition-all duration-150 enabled:cursor-pointer enabled:inset-shadow-control-highlight hover:scale-105 active:inset-shadow-control-pressed active:shadow-none disabled:pointer-events-none disabled:shadow-none disabled:hover:scale-100 sm:h-8 sm:w-8 [&_svg]:pointer-events-none bg-message-action text-message-action-foreground enabled:shadow-message-action/24 hover:bg-message-action-hover disabled:bg-foreground/12 disabled:text-muted-foreground"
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
        <ComposerSurface.ContextStrip className="justify-between text-xs @max-[370px]/composer-surface:text-[11px] @max-[335px]/composer-surface:gap-1 @max-[335px]/composer-surface:px-0.5 @max-[335px]/composer-surface:tracking-tight">
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            {w.ledger.space !== "Personal" && (
              <CalendarDays
                className="shrink-0 @max-[335px]/composer-surface:hidden"
                size={13}
              />
            )}
            {value.length >= 440 ? (
              <span className="tabular-nums" aria-live="polite">
                {value.length} / 500
              </span>
            ) : w.ledger.space === "Personal" ? (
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
                    className="min-w-0 max-w-52 shrink gap-1 px-1 text-xs tabular-nums"
                    aria-label={
                      "Switch account · " +
                      accountName(w) +
                      " · " +
                      w.ledger.accountCurrency
                    }
                  >
                    <span className="truncate">{accountName(w)}</span>
                    <span className="shrink-0">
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
            ) : (
              "Mar 2027 · USD"
            )}
          </span>
          <span className="text-right">
            {chat
              ? sharingTotals
                ? "Sends question, recent turns + totals"
                : "Sends question + recent turns"
              : providerState.platform === "linked"
                ? saving
                  ? "Saving to desktop…"
                  : "Saved on desktop"
                : providerState.platform === "offline"
                  ? "Local calculations only"
                  : w.ledger.space === "Personal"
                    ? "Sends prompt and layout IDs"
                    : "Sends prompt, dates, lock and layout IDs"}
          </span>
        </ComposerSurface.ContextStrip>
      </ComposerSurface.Shell>
    </div>
  );
}
