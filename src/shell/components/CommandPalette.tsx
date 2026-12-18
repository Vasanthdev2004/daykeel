/* Adapted from apps/web/src/components/CommandPalette.tsx @ 0cf50e1.
   MIT, see LICENSE.shell. */
"use client";
import { type LucideIcon } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandInput,
  CommandList,
  CommandItem,
  CommandShortcut,
  CommandFooter,
} from "./ui/command";
import { AutocompleteEmpty } from "./ui/autocomplete";

export interface WorkspaceCommand {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  group?: string;
  shortcut?: string;
}

export function CommandPalette({
  commands,
  onClose,
}: {
  commands: WorkspaceCommand[];
  onClose: () => void;
}) {
  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <CommandDialogPopup aria-label="All commands">
        <Command
          items={commands}
          itemToStringValue={(item) => {
            const command = item as WorkspaceCommand;
            return [command.label, command.group].join(" ").trim();
          }}
        >
          <CommandInput
            aria-label="Search commands"
            placeholder="Search decisions and commands…"
          />
          <AutocompleteEmpty className="empty:hidden not-empty:py-6">
            No matching commands
          </AutocompleteEmpty>
          <CommandList scrollAreaClassName="min-h-0 flex-1">
            {(item: WorkspaceCommand) => {
              const { id, label, icon: Icon, run, group, shortcut } = item;
              return (
                <CommandItem
                  key={id}
                  value={item}
                  onClick={() => {
                    onClose();
                    run();
                  }}
                >
                  <Icon className="size-4 text-muted-foreground" />
                  <span className="truncate">{label}</span>
                  {group && (
                    <span className="ms-auto text-muted-foreground text-xs">
                      {group}
                    </span>
                  )}
                  {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
                </CommandItem>
              );
            }}
          </CommandList>
          <CommandFooter>
            <span className="inline-flex items-center gap-2">
              <CommandShortcut>↑+↓</CommandShortcut> Navigate
            </span>
            <span className="inline-flex items-center gap-2">
              <CommandShortcut>Enter</CommandShortcut> Select
            </span>
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  );
}
