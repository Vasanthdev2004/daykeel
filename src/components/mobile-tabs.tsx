"use client";

import {
  CalendarDays,
  FolderOpen,
  LayoutDashboard,
  MessageSquare,
  Sun,
} from "lucide-react";
import { useSidebarMobile } from "@/shell/components/ui/sidebar";
import { ToggleGroup, Toggle } from "@/shell/components/ui/toggle-group";
import { Button } from "@/shell/components/ui/button";

const views = [
  { id: "today", label: "Today", icon: Sun },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "ask", label: "Ask", icon: MessageSquare },
  { id: "plan", label: "Plan", icon: LayoutDashboard },
] as const;
export type MobileTab = (typeof views)[number]["id"];

function tick() {
  try {
    navigator.vibrate?.(8);
  } catch {}
}

// Use the inspector's segmented control for the four mutually exclusive views.
// Decisions opens the existing sidebar without changing the active view.
export function MobileTabs({
  active,
  go,
}: {
  active: MobileTab;
  go: (tab: MobileTab) => void;
}) {
  const { setOpenMobile } = useSidebarMobile();
  const item =
    "h-12 min-w-0 flex-col gap-0.5 px-0 text-[11px] leading-4 sm:h-12 sm:text-[11px] [@media(max-height:520px)]:h-11";
  return (
    <nav
      aria-label="Sections"
      data-mobile-tabs=""
      className="relative z-10 shrink-0 border-t border-border bg-background px-2 py-1 md:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center gap-1">
        <ToggleGroup
          aria-label="Workspace views"
          variant="segmented"
          value={[active]}
          className="min-w-0 flex-1"
        >
          {views.map(({ id, label, icon: Icon }) => (
            <Toggle
              key={id}
              value={id}
              aria-label={id === "ask" ? "Ask Daykeel" : label}
              aria-current={active === id ? "page" : undefined}
              data-mobile-tab={id}
              className={item + " flex-1"}
              onClick={() => {
                tick();
                go(id);
              }}
            >
              <Icon className="size-5" />
              {label}
            </Toggle>
          ))}
        </ToggleGroup>
        <Button
          variant="ghost-muted"
          data-mobile-tab="decisions"
          aria-haspopup="dialog"
          onClick={() => {
            tick();
            setOpenMobile(true);
          }}
          className={item + " w-1/5 sm:px-0"}
        >
          <FolderOpen className="size-5" />
          Decisions
        </Button>
      </div>
    </nav>
  );
}
