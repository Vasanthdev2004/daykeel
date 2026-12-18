/* Adapted from T3 Tools Inc. chat/ComposerControlsBar, ProviderModelPicker and ComposerPrimaryActions
   @ 0cf50e1. MIT, see LICENSE.shell. */
import {
  ArrowUp,
  Plus,
  SlidersHorizontal,
  CircleAlert,
  Search,
  ReceiptText,
  FileUp,
  CalendarDays,
  ChevronsUpDown,
  Ellipsis,
  ArrowUpRight,
  SquarePen,
} from "lucide-react";
import {
  ComposerSurface,
  composerMainSurfaceClassName,
} from "./ComposerSurface";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";
import { Button } from "../ui/button";
import { ChoiceMenu } from "../ui/choices";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuSeparator,
  MenuItem,
} from "../ui/menu";
import { useWork } from "@/components/context";
import { accountId, accountName, accounts } from "@/lib/accounts";
import { FollowUpItem } from "@/visuals/FollowUpItem";
import { ComposerBanner } from "./ComposerBanner";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { Textarea } from "../ui/textarea";
import { Kbd } from "../ui/kbd";
import { useRef } from "react";
import type { ProviderState } from "@/lib/providers";
import { ProviderModelIcon } from "./ProviderModelIcon";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { LiveActivityRow, type StreamProgress } from "./LiveActivityRow";
import type { Decision, Workspace } from "@/lib/tools";

export function ChatComposer({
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
}: {
  t: Decision;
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
  message: string;
  onDismiss?: () => void;
  retry?: () => void;
  edit: () => void;
  add: () => void;
  manage: (initial: string) => void;
  select: (t: Decision) => void;
  suggestions: string[];
  onNew: () => void;
  enterToSend: boolean;
}) {
  // The post-interrupt guard prevents a second click from immediately resubmitting.
  const { book, chooseAccount, openAccounts } = useWork();
  const lastStop = useRef(0);
  return (
    <div className="relative shrink-0 px-(--workspace-gutter) pb-3 pt-1">
      <ComposerSurface.Shell contextRow>
        {!message && !waiting && suggestions.length > 0 && (
          <div className="mb-2 flex gap-1.5 overflow-x-auto py-px px-0.5 [scrollbar-width:none] @max-[540px]/composer-surface:[mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)] @max-[540px]/composer-surface:pe-6">
            {suggestions.map((q) => (
              <FollowUpItem
                key={q}
                text={q}
                icon={<ArrowUpRight className="size-3!" />}
                disabled={waiting}
                onClick={() => send(q)}
              />
            ))}
          </div>
        )}
        {(message || waiting) && (
          <ComposerBanner.Dock>
            <ComposerBanner.Root
              className="flex-1"
              variant={waiting ? "default" : retry ? "error" : "warning"}
              role={retry ? "alert" : "status"}
            >
              <ComposerBanner.Row>
                <ComposerBanner.Icon>
                  {waiting ? (
                    <ProviderModelIcon
                      provider={providerState.active.provider}
                      className="size-3.5"
                    />
                  ) : (
                    <CircleAlert className="size-3.5" />
                  )}
                </ComposerBanner.Icon>
                <ComposerBanner.Content className="wrap-anywhere">
                  {waiting ? (
                    <LiveActivityRow
                      model={providerState.active.model}
                      progress={streamProgress}
                    />
                  ) : (
                    message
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
            className={composerMainSurfaceClassName()}
            onSubmit={(e) => {
              e.preventDefault();
              if (Date.now() - lastStop.current > 500) send(value);
            }}
          >
            <Textarea
              unstyled
              ref={inputRef}
              rows={1}
              maxLength={500}
              aria-label="Ask a follow-up"
              value={value}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  (enterToSend || e.ctrlKey || e.metaKey) &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send(value);
                }
              }}
              className="block w-full text-base sm:text-[15px] [&_textarea]:block [&_textarea]:max-h-32 [&_textarea]:min-h-14! [&_textarea]:resize-none [&_textarea]:bg-transparent [&_textarea]:px-4 [&_textarea]:pt-3.5 [&_textarea]:placeholder:text-muted-foreground"
              placeholder={
                waiting
                  ? "Preparing your tools…"
                  : "Ask a follow-up or change a plan…"
              }
            />
            <div className="flex items-center justify-between gap-1 px-2 pb-2">
              <div className="flex min-w-0 items-center gap-1">
                <Menu>
                  <MenuTrigger
                    render={
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Composer actions"
                      />
                    }
                  >
                    <Plus />
                  </MenuTrigger>
                  <MenuPopup side="top" align="start" className="min-w-52">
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
                  </MenuPopup>
                </Menu>
                <ComposerControl
                  size="xs"
                  onClick={edit}
                  aria-label="Edit assumptions"
                >
                  <ComposerControlIcon icon={SlidersHorizontal} size="xs" />
                  <span
                    data-composer-control-label
                    className="@max-[275px]/composer-surface:hidden"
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
                      className="min-w-0 max-w-48 shrink data-popup-open:bg-accent @max-[400px]/composer-surface:min-w-8"
                    >
                      <span
                        data-composer-control-label
                        className="truncate @max-[400px]/composer-surface:hidden"
                      >
                        {t.name}
                      </span>
                      <ChevronsUpDown
                        data-composer-control-chevron
                        className="@max-[400px]/composer-surface:hidden"
                      />
                      <ComposerControlIcon
                        icon={Ellipsis}
                        size="sm"
                        className="@min-[400px]/composer-surface:hidden"
                      />
                    </ComposerControl>
                  }
                >
                  <MenuItem onClick={onNew}>
                    <SquarePen /> New decision
                  </MenuItem>
                </ChoiceMenu>
                <ProviderModelPicker
                  state={providerState}
                  onChange={onProviderChange}
                  onProviders={onProviders}
                />
              </div>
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
                        disabled={!value.trim()}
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
            </div>
          </form>
        </ComposerSurface.Host>
        <ComposerSurface.ContextStrip className="justify-between text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            {w.ledger.space !== "Personal" && <CalendarDays size={13} />}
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
                    className="min-w-0 max-w-[min(40vw,13rem)] px-1"
                    aria-label={
                      "Switch account · " +
                      accountName(w) +
                      " · " +
                      w.ledger.accountCurrency
                    }
                  >
                    <span className="truncate">{accountName(w)}</span> ·{" "}
                    {w.ledger.accountCurrency}
                    <ChevronsUpDown />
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
            {w.ledger.space === "Personal"
              ? "Sends prompt and layout IDs"
              : "Sends prompt, dates, lock and layout IDs"}
          </span>
        </ComposerSurface.ContextStrip>
      </ComposerSurface.Shell>
    </div>
  );
}
