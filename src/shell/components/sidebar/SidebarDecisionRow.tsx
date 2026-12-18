/* Adapted from apps/web/src/components/sidebar/SidebarThreadRow.tsx
   and components/ThreadHoverCard.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useState } from "react";
import { Copy, Ellipsis, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { dateLabel } from "@/lib/transactions";
import { forecast } from "@/lib/forecast";
import type { Ledger } from "@/lib/ledger";
import type { Decision } from "@/lib/tools";
import { cn } from "@/shell/lib/utils";
import { ActionButton } from "../ui/action-button";
import { Button } from "../ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from "../ui/menu";
import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export type DecisionAction = "rename" | "duplicate" | "discard";

export function SidebarDecisionRow({
  decision,
  ledger,
  active,
  onSelect,
  onPin,
  onAction,
}: {
  decision: Decision;
  ledger: Ledger;
  active: boolean;
  onSelect: () => void;
  onPin: () => void;
  onAction?: (action: DecisionAction) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const result = forecast(ledger, decision.plan);
  const alert = result.blocked ?? result.breach;
  const next =
    result.blocked ??
    result.breach ??
    result.series.find((row) => row.id !== "opening");
  const label =
    decision.seen !== ledger.revision
      ? "Review"
      : next
        ? ledger.space === "Personal"
          ? dateLabel(next.day)
          : "Mar " + next.day
        : "";
  const status = result.blocked
    ? "Rate needed for " + result.blocked.label
    : result.breach
      ? "Below reserve on " +
        (ledger.space === "Personal"
          ? dateLabel(result.breach.day, true)
          : "March " + result.breach.day)
      : "On track";
  const pinLabel = decision.pinned ? "Unpin" : "Pin";
  const PinIcon = decision.pinned ? PinOff : Pin;
  const titleId = "sidebar-decision-" + decision.id;
  function togglePin() {
    const keyboard = document.activeElement?.matches(":focus-visible");
    onPin();
    // The row remounts in the other list when pinned or unpinned.
    if (keyboard)
      requestAnimationFrame(() => document.getElementById(titleId)?.focus());
  }

  return (
    <SidebarMenuItem
      data-sidebar-row={decision.id}
      className={cn(
        "group/sidebar-row relative rounded-md text-left select-none",
        active
          ? "bg-sidebar-row-active text-sidebar-foreground light:ring-1 light:ring-inset light:ring-sidebar-border/70"
          : menuOpen
            ? "bg-sidebar-row-selected"
            : "hover:bg-sidebar-row-hover",
      )}
    >
      <Tooltip disabled={menuOpen}>
        <TooltipTrigger
          render={
            <SidebarMenuButton
              id={titleId}
              aria-current={active ? "page" : undefined}
              aria-keyshortcuts={onAction ? "F2 Shift+F10" : "Shift+F10"}
              className={cn(
                "h-9 gap-2.5 rounded-md pr-16 hover:bg-transparent pointer-coarse:h-11 pointer-coarse:pr-24",
                active
                  ? "text-sidebar-foreground"
                  : "font-normal text-sidebar-foreground/75",
              )}
              onClick={onSelect}
              onDoubleClick={(event) => {
                if (
                  !event.ctrlKey &&
                  !event.altKey &&
                  !event.metaKey &&
                  !event.shiftKey
                )
                  onAction?.("rename");
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenuOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === "F2" && onAction) {
                  event.preventDefault();
                  onAction("rename");
                }
                if (
                  event.key === "ContextMenu" ||
                  (event.shiftKey && event.key === "F10")
                ) {
                  event.preventDefault();
                  setMenuOpen(true);
                }
              }}
            />
          }
        >
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              alert ? "bg-amber-400" : "bg-emerald-400/80",
            )}
            aria-label={alert ? "Needs attention" : "On track"}
          />
          <span dir="auto" className="min-w-0 truncate">
            {decision.name}
          </span>
          <span className="sr-only">{label}</span>
        </TooltipTrigger>
        <TooltipPopup
          variant="glass"
          side="right"
          align="start"
          className="max-w-80 text-left whitespace-normal"
        >
          <div className="flex min-w-0 max-w-80 flex-col gap-2 px-1 py-2">
            <div
              className="min-w-0 truncate text-xs leading-tight font-medium text-foreground"
              dir="auto"
            >
              {decision.name}
            </div>
            <div className="grid gap-1.5 pl-0.5 text-xs text-muted-foreground">
              <span dir="auto">{decision.lastPrompt || decision.question}</span>
              <span className="border-t border-border/60 pt-2">{status}</span>
            </div>
          </div>
        </TooltipPopup>
      </Tooltip>
      {/* Keep the status slot fixed so the title does not reflow as the actions take its place. */}
      <div className="group/sidebar-status-slot pointer-events-none absolute inset-y-0 right-1 flex items-center justify-end">
        <span
          aria-hidden
          className={cn(
            "mr-1.5 text-xs text-muted-foreground tabular-nums group-has-[:focus-visible]/sidebar-status-slot:opacity-0 group-any-hover/sidebar-row:opacity-0 pointer-coarse:mr-11 pointer-coarse:opacity-100!",
            menuOpen && "opacity-0",
          )}
        >
          {label}
        </span>
        <div
          className={cn(
            "pointer-events-none absolute right-0 flex items-center opacity-0 transition-opacity has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 group-any-hover/sidebar-row:pointer-events-auto group-any-hover/sidebar-row:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
            menuOpen && "pointer-events-auto opacity-100",
          )}
        >
          <ActionButton
            size="icon-xs"
            aria-label={pinLabel + " " + decision.name}
            className="pointer-coarse:hidden"
            onClick={togglePin}
          >
            <PinIcon />
          </ActionButton>
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger
              render={
                <Button
                  variant="ghost-muted"
                  size="icon-xs"
                  className="pointer-coarse:size-10"
                  aria-label={"Actions for " + decision.name}
                />
              }
            >
              <Ellipsis />
            </MenuTrigger>
            <MenuPopup align="end" className="min-w-44">
              <MenuItem onClick={togglePin}>
                <PinIcon /> {pinLabel} decision
              </MenuItem>
              {onAction && (
                <>
                  <MenuItem onClick={() => onAction("rename")}>
                    <Pencil /> Rename{" "}
                    <MenuShortcut aria-hidden>F2</MenuShortcut>
                  </MenuItem>
                  <MenuItem onClick={() => onAction("duplicate")}>
                    <Copy /> Duplicate scenario
                  </MenuItem>
                  {decision.id.startsWith("copy-") && (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        variant="destructive"
                        onClick={() => onAction("discard")}
                      >
                        <Trash2 /> Discard copy
                      </MenuItem>
                    </>
                  )}
                </>
              )}
            </MenuPopup>
          </Menu>
        </div>
      </div>
    </SidebarMenuItem>
  );
}
