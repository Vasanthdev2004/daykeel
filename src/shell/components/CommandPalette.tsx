/* Adapted from apps/web/src/components/CommandPalette.tsx @ 0cf50e1.
   MIT, see LICENSE.shell. */
"use client";
import { useState } from "react";
import {
  ChevronRight,
  CornerDownLeft,
  FolderOpen,
  type LucideIcon,
} from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandInput,
  CommandList,
  CommandListHeading,
  CommandItem,
  CommandShortcut,
  CommandFooter,
} from "./ui/command";
import { AutocompleteClear, AutocompleteEmpty } from "./ui/autocomplete";
import { Button } from "./ui/button";
import { Kbd } from "./ui/kbd";
import { cn } from "../lib/utils";

export interface WorkspaceCommand {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  group?: string;
  question?: string;
  shortcut?: string;
}

// Keep the matching part of a long question in the visible preview.
function preview(question: string, term: string) {
  if (!term) return question;
  const index = question.toLowerCase().indexOf(term);
  if (index < 0) return question;
  const start = index > 26 ? question.indexOf(" ", index - 18) + 1 : 0;
  return (
    <>
      {start > 0 && start <= index
        ? "…" + question.slice(start, index)
        : question.slice(0, index)}
      <span className="font-medium text-foreground">
        {question.slice(index, index + term.length)}
      </span>
      {question.slice(index + term.length)}
    </>
  );
}

export function CommandPalette({
  commands,
  decisionSpace,
  onClose,
}: {
  commands: WorkspaceCommand[];
  decisionSpace?: string;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const results = decisionSpace
    ? commands.filter(({ label, question }) =>
        [label, question].some((text) => text?.toLowerCase().includes(term)),
      )
    : undefined;
  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <CommandDialogPopup
        aria-label={decisionSpace ? "Search decisions" : "All commands"}
      >
        <Command
          items={commands}
          filteredItems={results}
          onValueChange={setQuery}
          itemToStringValue={(item) => {
            const command = item as WorkspaceCommand;
            return [command.label, command.group, command.question]
              .join(" ")
              .trim();
          }}
        >
          <div className="flex shrink-0 items-center border-b border-border pe-2">
            <div className="relative min-w-0 flex-1">
              <CommandInput
                // CommandDialogPopup focuses this input after it records the opener.
                autoFocus={false}
                aria-label={
                  decisionSpace ? "Search decisions" : "Search commands"
                }
                placeholder={
                  decisionSpace
                    ? "Search decisions…"
                    : "Search decisions and commands…"
                }
                className={cn(
                  "*:data-[slot=autocomplete-input]:text-base",
                  query && "*:data-[slot=autocomplete-input]:pe-9!",
                )}
                enterKeyHint="search"
              />
              <AutocompleteClear
                aria-label="Clear search"
                className="end-2 size-10 sm:size-8"
              />
            </div>
            <Button
              variant="ghost-muted"
              size="sm"
              className="max-sm:h-11 sm:px-1"
              aria-label="Cancel search"
              onClick={onClose}
            >
              <span className="sm:hidden">Cancel</span>
              <Kbd className="max-sm:hidden">Esc</Kbd>
            </Button>
          </div>
          {decisionSpace && results && (
            <CommandListHeading className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-0.5">
              <FolderOpen className="size-3.5" />
              {decisionSpace}
              <span role="status" className="ms-auto font-normal tabular-nums">
                {results.length}{" "}
                {term
                  ? results.length === 1
                    ? "match"
                    : "matches"
                  : results.length === 1
                    ? "decision"
                    : "decisions"}
              </span>
            </CommandListHeading>
          )}
          <AutocompleteEmpty className="empty:hidden not-empty:px-5 not-empty:py-8">
            {decisionSpace ? (
              <>
                <p className="font-medium text-foreground">
                  No matching decisions
                </p>
                <p className="mt-1 text-sm">
                  Try a name or part of a question.
                </p>
              </>
            ) : (
              "No matching commands"
            )}
          </AutocompleteEmpty>
          <CommandList scrollAreaClassName="min-h-0 flex-1">
            {(item: WorkspaceCommand) => {
              const {
                id,
                label,
                icon: Icon,
                run,
                group,
                shortcut,
                question,
              } = item;
              return (
                <CommandItem
                  key={id}
                  value={item}
                  className={
                    question
                      ? "group/result cursor-pointer gap-3 py-2.5"
                      : undefined
                  }
                  onClick={() => {
                    onClose();
                    run();
                  }}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span
                      dir="auto"
                      className={cn(
                        "block truncate",
                        question && "font-medium",
                      )}
                    >
                      {label}
                    </span>
                    {question && (
                      <span
                        dir="auto"
                        className="mt-0.5 line-clamp-2 text-sm leading-5 text-muted-foreground wrap-anywhere sm:line-clamp-1 sm:text-[13px]"
                      >
                        {preview(question, term)}
                      </span>
                    )}
                  </span>
                  {decisionSpace ? (
                    <>
                      <CornerDownLeft className="size-4 shrink-0 text-icon-muted opacity-0 group-data-highlighted/result:opacity-100 max-sm:hidden" />
                      <ChevronRight className="size-4 shrink-0 text-icon-muted sm:hidden" />
                    </>
                  ) : (
                    group && (
                      <span className="ms-auto text-muted-foreground text-xs">
                        {group}
                      </span>
                    )
                  )}
                  {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
                </CommandItem>
              );
            }}
          </CommandList>
          {results?.length !== 0 && (
            <CommandFooter className="text-xs max-sm:hidden">
              <span className="inline-flex items-center gap-2">
                <CommandShortcut>↑+↓</CommandShortcut> Navigate
              </span>
              <span className="inline-flex items-center gap-2">
                <CommandShortcut>Enter</CommandShortcut>{" "}
                {decisionSpace ? "Open decision" : "Select"}
              </span>
            </CommandFooter>
          )}
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
