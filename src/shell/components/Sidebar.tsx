/* Adapted from T3 Tools Inc. Sidebar.tsx, sidebar/SidebarChrome.tsx and
   sidebar/SidebarThreadRow.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useState } from "react";
import { smallSail } from "../daykeel.mjs";
import {
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FolderOpen,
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
  Sun,
} from "lucide-react";
import {
  SidebarTrigger,
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  useSidebarMobile,
} from "./ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";
import { ChoiceMenu } from "./ui/choices";
import { ActionButton } from "./ui/action-button";
import {
  SidebarDecisionRow,
  type DecisionAction,
} from "./sidebar/SidebarDecisionRow";
import type { Decision, Workspace } from "@/lib/tools";
import type { Space } from "@/lib/ledger";

function SidebarChromeHeader() {
  return (
    <div className="relative flex h-[var(--workspace-topbar-height)] shrink-0 flex-row items-center gap-2 pr-3 md:pl-(--workspace-titlebar-content-left)">
      <div className="relative z-10 ml-(--workspace-controls-left) flex shrink-0 items-center md:hidden">
        <SidebarTrigger aria-label="Close navigation" />
      </div>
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

export function ThreadSidebar({
  copilot,
  onChat,
  today,
  onToday,
  calendar,
  onCalendar,
  layoutStatus = "Live layouts",
  workspace: w,
  preview,
  onSelect,
  onManage,
  onAccounts,
  onPin,
  onDecisionAction,
  onChange,
  onNew,
  onSearch,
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
  layoutStatus?: string;
  preview: Decision | null;
  onAccounts: () => void;
  onManage: (initial: string) => void;
  onSelect: (d: Decision) => void;
  onPin: (d: Decision) => void;
  onDecisionAction?: (action: DecisionAction, decision: Decision) => void;
  onChange: (space: Space) => void;
  onNew: () => void;
  onSearch: () => void;
  onReset: () => void;
  onSettings: () => void;
}) {
  const { setOpenMobile } = useSidebarMobile();
  const [collapsed, collapse] = useState(false);
  const pinned = w.tools.filter((t) => t.pinned);
  const decisions = w.tools.filter((t) => !t.pinned);
  const close = () => setOpenMobile(false);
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
  return (
    <>
      <SidebarChromeHeader />
      <SidebarContent
        className="min-h-full"
        fixedHeader={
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
                    onSearch();
                  }}
                >
                  <Search />
                  Search decisions
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => {
                    close();
                    if (w.ledger.space === "Personal") onManage("list");
                    else onChange("Personal");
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
            </SidebarMenu>
          </SidebarGroup>
        }
      >
        <SidebarGroup className="flex-1">
          <ChoiceMenu<Space>
            value={w.ledger.space}
            items={[
              { label: "Studio", value: "Studio" },
              { label: "Household", value: "Household" },
              { label: "Personal", value: "Personal" },
            ]}
            onChange={(space) => {
              collapse(false);
              onChange(space);
              close();
            }}
            trigger={
              <SidebarMenuButton
                variant="outline"
                className="my-1 shrink-0 font-medium text-sidebar-foreground"
              >
                {w.ledger.space === "Personal" ? <Wallet /> : <FolderOpen />}
                {w.ledger.space}
                <span className="ms-auto text-xs font-normal text-muted-foreground">
                  Workspace
                </span>
                <ChevronsUpDown className="size-3.5" />
              </SidebarMenuButton>
            }
          />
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
                className="ms-auto max-md:size-11"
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
      </SidebarContent>
      <SidebarFooter className="gap-1! border-t border-sidebar-border">
        <SidebarMenuButton
          title={
            w.ledger.space === "Personal"
              ? "Reset personal ledger"
              : "Reset sample data"
          }
          aria-label={
            w.ledger.space === "Personal"
              ? "Reset personal ledger"
              : "Reset sample data"
          }
          onClick={() => {
            close();
            onReset();
          }}
        >
          <Database />
          {w.ledger.space === "Personal" ? "Personal ledger" : "Sample data"}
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
