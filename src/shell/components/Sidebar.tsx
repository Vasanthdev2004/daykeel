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
import { Input } from "./ui/input";
import { Button } from "./ui/button";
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
        <svg aria-hidden="true" width="18" height="20" viewBox="0 0 32 36">
          <path fillRule="evenodd" fill="currentColor" d={smallSail} />
        </svg>
        <span className="text-[17px] leading-none font-semibold tracking-[-0.045em]">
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
  onReset,
  onSettings,
}: {
  workspace: Workspace;
  copilot?: boolean;
  onChat?: () => void;
  today?: boolean;
  onToday?: () => void;
  layoutStatus?: string;
  preview: Decision | null;
  onAccounts: () => void;
  onManage: (initial: string) => void;
  onSelect: (d: Decision) => void;
  onPin: (d: Decision) => void;
  onDecisionAction?: (action: DecisionAction, decision: Decision) => void;
  onChange: (space: Space) => void;
  onNew: () => void;
  onReset: () => void;
  onSettings: () => void;
}) {
  const { setOpenMobile } = useSidebarMobile();
  const [query, search] = useState<string | null>(null);
  const [collapsed, collapse] = useState(false);
  const visible = w.tools.filter(
    (t) =>
      !query ||
      (t.name + " " + t.question).toLowerCase().includes(query.toLowerCase()),
  );
  const pinned = visible.filter((t) => t.pinned);
  const close = () => {
    setOpenMobile(false);
    search(null);
  };
  function row(thread: Decision) {
    return (
      <SidebarDecisionRow
        key={thread.id}
        decision={preview?.id === thread.id ? preview : thread}
        ledger={w.ledger}
        active={!copilot && !today && w.active === thread.id}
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
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={today}
                    onClick={() => {
                      close();
                      onToday();
                    }}
                  >
                    <CalendarDays /> Today
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {onChat && (
                <SidebarMenuItem>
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
              <SidebarMenuItem>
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
                {query === null ? (
                  <SidebarMenuButton onClick={() => search("")}>
                    <Search />
                    Search decisions
                  </SidebarMenuButton>
                ) : (
                  <Input
                    size="sm"
                    autoFocus
                    aria-label="Search decisions"
                    placeholder="Search decisions"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") search(null);
                      if (e.key === "Enter" && visible[0]) {
                        onSelect(visible[0]);
                        close();
                      }
                    }}
                    onBlur={() => {
                      if (!query) search(null);
                    }}
                  />
                )}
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
          {pinned.length > 0 && (
            <>
              <div className="flex items-center gap-2 px-2.5 pt-4 pb-2 text-xs text-muted-foreground">
                <Pin size={13} />
                Pinned
              </div>
              <SidebarMenu className="gap-0.5">{pinned.map(row)}</SidebarMenu>
            </>
          )}
          <ChoiceMenu<Space>
            value={w.ledger.space}
            items={[
              { label: "Studio", value: "Studio" },
              { label: "Household", value: "Household" },
              { label: "Personal", value: "Personal" },
            ]}
            onChange={(space) => {
              onChange(space);
              close();
            }}
            trigger={
              <Button
                variant="ghost-muted"
                size="xs"
                aria-label="Workspace"
                className="mt-4 self-start px-2.5 text-xs!"
              >
                Workspace <ChevronsUpDown className="size-3.5!" />
              </Button>
            }
          />
          <div className="flex items-center pr-1">
            <SidebarMenuButton
              className="text-foreground!"
              aria-expanded={!collapsed}
              onClick={() => collapse(!collapsed)}
            >
              <FolderOpen />
              <span>{w.ledger.space}</span>
              {collapsed ? (
                <ChevronRight className="size-3!" />
              ) : (
                <ChevronDown className="size-3!" />
              )}
            </SidebarMenuButton>
            <ActionButton
              size="icon-xs"
              variant="ghost-muted"
              aria-label="Add a decision"
              onClick={() => {
                close();
                onNew();
              }}
            >
              <Plus />
            </ActionButton>
          </div>
          {(!collapsed || query) && (
            <SidebarMenu className="gap-0.5 pl-2">
              {visible.filter((d) => !d.pinned).map(row)}
            </SidebarMenu>
          )}
          {visible.length === 0 && (
            <Button
              variant="ghost-muted"
              size="xs"
              onClick={() => search(null)}
            >
              No matches · Clear search
            </Button>
          )}
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-1!">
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
        <SidebarMenu className="flex-row items-center">
          <SidebarMenuItem className="shrink-0">
            <Tooltip>
              <TooltipTrigger
                render={
                  <SidebarMenuButton
                    aria-label="Settings"
                    size="icon"
                    onClick={() => {
                      close();
                      onSettings();
                    }}
                  />
                }
              >
                <SettingsIcon />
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
