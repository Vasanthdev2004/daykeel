/* Adapted from T3 Tools Inc. Sidebar.tsx, sidebar/SidebarChrome.tsx and
   sidebar/SidebarThreadRow.tsx and apps/mobile/src/features/{threads/ThreadNavigationSidebar,layout/workspace/WorkspaceListHeader}.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useState } from "react";
import { smallSail } from "../daykeel.mjs";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FolderOpen,
  FolderPlus,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SquarePen,
  Database,
  Landmark,
  Wallet,
  MessagesSquare,
  FileUp,
  SettingsIcon,
  CircleDashed,
  CalendarDays,
  ClipboardCheck,
  Sun,
} from "lucide-react";
import {
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  useSidebarMobile,
} from "./ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { CommandPalette, type WorkspaceCommand } from "./CommandPalette";
import { Button } from "./ui/button";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuGroup,
  MenuGroupLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
} from "./ui/menu";
import { ActionButton } from "./ui/action-button";
import {
  SidebarDecisionRow,
  type DecisionAction,
} from "./sidebar/SidebarDecisionRow";
import type { Decision, Workspace } from "@/lib/tools";

function SidebarChromeHeader() {
  return (
    <div className="relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-3 md:pl-(--workspace-titlebar-content-left)">
      <div className="relative z-10 flex h-8 min-w-0 flex-1 items-center gap-2 text-foreground">
        <svg
          aria-hidden="true"
          width="20"
          height="23"
          className="text-foreground"
          viewBox="0 0 32 36"
        >
          <path fillRule="evenodd" fill="currentColor" d={smallSail} />
        </svg>
        <span className="text-[18px] leading-none font-semibold tracking-[-0.04em]">
          Daykeel
        </span>
      </div>
    </div>
  );
}

export type WorkspaceNavigation = {
  active: string;
  name: string;
  items: { value: string; label: string }[];
  onChange: (id: string) => void;
  onCreate: () => void;
  onRename?: () => void;
};

export function WorkspaceMenu({
  navigation,
  placement,
  onSelect,
}: {
  navigation: WorkspaceNavigation;
  placement: "header" | "decisions" | "sidebar";
  onSelect?: () => void;
}) {
  const { active, name, items, onChange, onCreate, onRename } = navigation;
  const example = (id: string) => id === "Studio" || id === "Household";
  function group(samples: boolean) {
    return (
      <MenuGroup>
        <MenuGroupLabel>
          {samples ? "Samples" : "Your workspaces"}
        </MenuGroupLabel>
        {items
          .filter(({ value }) => example(value) === samples)
          .map(({ value, label }) => (
            <MenuRadioItem
              key={value}
              value={value}
              closeOnClick
              className="min-h-11 sm:min-h-8"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {samples ? (
                  <FolderOpen className="text-muted-foreground" />
                ) : (
                  <Wallet className="text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 wrap-anywhere" title={label}>
                  {label}
                </span>
                <MenuRadioItemIndicator />
              </span>
            </MenuRadioItem>
          ))}
      </MenuGroup>
    );
  }
  return (
    <Menu>
      <MenuTrigger
        render={
          placement !== "sidebar" ? (
            <Button
              variant={placement === "decisions" ? "ghost" : "ghost-muted"}
              size="sm"
              aria-label={name + " Workspace"}
              title={name}
              className={
                placement === "decisions"
                  ? "h-11 min-w-0 shrink gap-1 px-1 text-lg font-semibold sm:h-11 sm:text-lg"
                  : "h-11 min-w-0 shrink gap-1 px-1 sm:h-11"
              }
            >
              <span className="truncate">{name}</span>
              <ChevronDown className="size-4" />
            </Button>
          ) : (
            <SidebarMenuButton
              variant="outline"
              title={name}
              className="my-1 shrink-0 font-medium text-sidebar-foreground"
            >
              {example(active) ? <FolderOpen /> : <Wallet />}
              <span className="min-w-0 truncate">{name}</span>{" "}
              <span className="ms-auto shrink-0 text-xs font-normal text-muted-foreground">
                Workspace
              </span>
              <ChevronsUpDown className="size-3.5" />
            </SidebarMenuButton>
          )
        }
      />
      <MenuPopup align="start" className="w-64">
        <MenuRadioGroup
          value={active}
          onValueChange={(id: string) => {
            if (id !== active) {
              onSelect?.();
              onChange(id);
            }
          }}
        >
          {group(false)}
          <MenuSeparator />
          {group(true)}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem
          className="min-h-11 sm:min-h-8"
          onClick={() => {
            onSelect?.();
            onCreate();
          }}
        >
          <FolderPlus /> New workspace
        </MenuItem>
        {onRename && (
          <MenuItem
            className="min-h-11 sm:min-h-8"
            onClick={() => {
              onSelect?.();
              onRename();
            }}
          >
            <Pencil /> Rename workspace
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}

export function ThreadSidebar({
  copilot,
  onChat,
  today,
  onToday,
  calendar,
  onCalendar,
  onScorecard,
  layoutStatus = "Live layouts",
  workspace: w,
  preview,
  onSelect,
  onManage,
  onAccounts,
  onPin,
  onDecisionAction,
  navigation,
  onNew,
  decisionCommands,
  onReset,
  onSettings,
}: {
  workspace: Workspace;
  copilot?: boolean;
  onChat?: () => void;
  today?: boolean;
  onToday?: () => void;
  calendar?: boolean;
  onCalendar?: () => void;
  onScorecard: () => void;
  layoutStatus?: string;
  preview: Decision | null;
  onAccounts: () => void;
  onManage: (initial: string) => void;
  onSelect: (d: Decision) => void;
  onPin: (d: Decision) => void;
  onDecisionAction?: (action: DecisionAction, decision: Decision) => void;
  navigation: WorkspaceNavigation;
  onNew: () => void;
  decisionCommands: WorkspaceCommand[];
  onReset: () => void;
  onSettings: () => void;
}) {
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [searching, setSearching] = useState(false);
  const [collapsed, collapse] = useState(false);
  const pinned = w.tools.filter((t) => t.pinned);
  const decisions = w.tools.filter((t) => !t.pinned);
  const close = () => setOpenMobile(false);
  const resetLabel = navigation.onRename
    ? "Reset account in " + navigation.name
    : w.ledger.space === "Personal"
      ? "Reset personal ledger"
      : "Reset sample data";
  function row(thread: Decision) {
    return (
      <SidebarDecisionRow
        key={thread.id}
        decision={preview?.id === thread.id ? preview : thread}
        ledger={w.ledger}
        active={!copilot && !today && !calendar && w.active === thread.id}
        onSelect={() => {
          onSelect(thread);
          close();
        }}
        onPin={() => {
          if (thread.pinned) collapse(false);
          onPin(thread);
        }}
        onAction={
          onDecisionAction &&
          ((action) => {
            close();
            onDecisionAction(action, thread);
          })
        }
      />
    );
  }
  const workspaceMenu = (
    <WorkspaceMenu
      placement={isMobile ? "decisions" : "sidebar"}
      navigation={navigation}
      onSelect={() => {
        collapse(false);
        close();
      }}
    />
  );
  const utilities = (
    <>
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={() => {
            close();
            onScorecard();
          }}
        >
          <ClipboardCheck /> Scorecard
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={() => {
            close();
            if (w.ledger.space === "Personal") onManage("list");
            else navigation.onChange("Personal");
          }}
        >
          <Wallet />
          {w.ledger.space === "Personal"
            ? "Transactions"
            : "Switch to Personal"}
        </SidebarMenuButton>
      </SidebarMenuItem>
      {w.ledger.space === "Personal" && (
        <SidebarMenuItem>
          <SidebarMenuButton
            onClick={() => {
              close();
              onAccounts();
            }}
            aria-label="Accounts and transfers"
          >
            <Landmark />
            <span className="truncate">Accounts and transfers</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      )}
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={() => {
            close();
            onManage("import");
          }}
        >
          <FileUp /> Import CSV
        </SidebarMenuButton>
      </SidebarMenuItem>
    </>
  );
  return (
    <>
      {isMobile ? (
        <div className="flex min-h-14 shrink-0 items-center gap-1 px-2">
          <ActionButton
            aria-label="Close navigation"
            className="size-11 rounded-full"
            onClick={close}
          >
            <ArrowLeft className="size-5" />
          </ActionButton>
          {workspaceMenu}
          <ActionButton
            aria-label="Search decisions"
            aria-haspopup="dialog"
            className="ms-auto size-11 rounded-full"
            onClick={() => setSearching(true)}
          >
            <Search className="size-5" />
          </ActionButton>
          <ActionButton
            aria-label="New decision"
            className="size-11 rounded-full"
            onClick={() => {
              close();
              onNew();
            }}
          >
            <SquarePen className="size-5" />
          </ActionButton>
        </div>
      ) : (
        <SidebarChromeHeader />
      )}
      {searching && (
        <CommandPalette
          commands={decisionCommands}
          decisionSpace={navigation.name}
          onClose={() => setSearching(false)}
          onSelect={close}
        />
      )}
      <SidebarContent
        className="min-h-full"
        fixedHeader={
          !isMobile && (
            <SidebarGroup className="z-[1]">
              <SidebarMenu>
                {onToday && (
                  <SidebarMenuItem className="max-md:hidden">
                    <SidebarMenuButton
                      isActive={today}
                      onClick={() => {
                        close();
                        onToday();
                      }}
                    >
                      <Sun /> Today
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
                {onCalendar && (
                  <SidebarMenuItem className="max-md:hidden">
                    <SidebarMenuButton
                      isActive={calendar}
                      onClick={() => {
                        close();
                        onCalendar();
                      }}
                    >
                      <CalendarDays /> Calendar
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
                {onChat && (
                  <SidebarMenuItem className="max-md:hidden">
                    <SidebarMenuButton
                      isActive={copilot}
                      onClick={() => {
                        close();
                        onChat();
                      }}
                    >
                      <MessagesSquare /> Ask Daykeel
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
                <SidebarMenuItem className="md:mt-1.5 md:border-t md:border-sidebar-border md:pt-2">
                  <SidebarMenuButton
                    onClick={() => {
                      close();
                      onNew();
                    }}
                  >
                    <SquarePen />
                    New decision
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    aria-haspopup="dialog"
                    onClick={() => {
                      close();
                      setSearching(true);
                    }}
                  >
                    <Search />
                    Search decisions
                  </SidebarMenuButton>
                </SidebarMenuItem>
                {utilities}
              </SidebarMenu>
            </SidebarGroup>
          )
        }
      >
        <SidebarGroup className="flex-1">
          {!isMobile && workspaceMenu}
          {pinned.length > 0 && (
            <>
              <div className="flex items-center gap-2 px-2.5 pt-3 pb-2 text-xs font-medium text-muted-foreground">
                <Pin size={13} />
                Pinned
              </div>
              <SidebarMenu className="gap-0.5">{pinned.map(row)}</SidebarMenu>
            </>
          )}
          {decisions.length > 0 && (
            <div className="mt-1 flex items-center pr-1">
              <SidebarMenuButton
                size="sm"
                className="w-auto gap-1.5 max-md:h-11"
                aria-expanded={!collapsed}
                onClick={() => collapse(!collapsed)}
              >
                Decisions
                {collapsed ? (
                  <ChevronRight className="size-3" />
                ) : (
                  <ChevronDown className="size-3" />
                )}
              </SidebarMenuButton>
              <ActionButton
                size="icon-xs"
                variant="ghost-muted"
                className="ms-auto max-md:hidden"
                aria-label="Add a decision"
                onClick={() => {
                  close();
                  onNew();
                }}
              >
                <Plus />
              </ActionButton>
            </div>
          )}
          {!collapsed && decisions.length > 0 && (
            <SidebarMenu className="gap-0.5">{decisions.map(row)}</SidebarMenu>
          )}
        </SidebarGroup>
        {isMobile && (
          <SidebarGroup>
            <SidebarMenu className="border-t border-sidebar-border pt-2">
              {utilities}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="gap-1! border-t border-sidebar-border">
        <SidebarMenuButton
          title={resetLabel}
          aria-label={resetLabel}
          onClick={() => {
            close();
            onReset();
          }}
        >
          <Database />
          {w.ledger.space === "Personal"
            ? navigation.onRename
              ? "Reset account"
              : "Personal ledger"
            : "Sample data"}
          <RotateCcw className="ml-auto size-3.5!" />
        </SidebarMenuButton>
        <SidebarMenu className="flex-row flex-wrap items-center">
          <SidebarMenuItem className="shrink-0">
            <Tooltip>
              <TooltipTrigger
                render={
                  <SidebarMenuButton
                    aria-label="Settings"
                    className="w-auto text-sm"
                    onClick={() => {
                      close();
                      onSettings();
                    }}
                  />
                }
              >
                <SettingsIcon /> Settings
              </TooltipTrigger>
              <TooltipPopup>Settings</TooltipPopup>
            </Tooltip>
          </SidebarMenuItem>
          <SidebarMenuItem className="ml-auto flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
            <CircleDashed size={14} />
            {layoutStatus}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}
