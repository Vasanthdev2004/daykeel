/* Adapted from routes/_chat.settings.tsx, settings/SettingsSidebarNav.tsx
   and settings/SettingsBreadcrumb.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { useState, useRef, type ReactNode } from "react";
import { RotateCcw, Search, X, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";
import { AppRouteModal } from "../AppRouteModal";
import {
  SidebarContent,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "../ui/sidebar";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "../ui/empty";
import { Kbd } from "../ui/kbd";
import { Button } from "../ui/button";
import { ActionButton } from "../ui/action-button";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { handleSettingsSectionKeyDown } from "./settingsSectionNavigation";

export type SettingsCategory = {
  title: string;
  icon: LucideIcon;
  group: string;
  sections: {
    title: string;
    content?: ReactNode;
    keywords?: string;
    rows: {
      title: string;
      description?: string;
      control?: ReactNode;
      status?: ReactNode;
      children?: ReactNode;
      inline?: boolean;
      onReset?: () => void;
      resetLabel?: string;
    }[];
  }[];
};

export function SettingsPanel({
  categories,
  initialCategory,
  onClose,
  onReset,
  canReset,
}: {
  categories: SettingsCategory[];
  initialCategory?: string;
  onClose: () => void;
  onReset: () => void;
  canReset: boolean;
}) {
  const [index, select] = useState(() =>
    Math.max(
      0,
      categories.findIndex((c) => c.title === initialCategory),
    ),
  );
  const [query, setQuery] = useState("");
  const [expanded, expand] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const current = categories[index];
  const filter = query.trim().toLowerCase();
  const results = filter
    ? categories
        .flatMap((category) =>
          category.sections.map((section) => ({
            ...section,
            rows: section.rows.filter((row) =>
              [category.title, section.title, row.title, row.description]
                .join(" ")
                .toLowerCase()
                .includes(filter),
            ),
          })),
        )
        .filter(
          (section) =>
            section.rows.length > 0 ||
            (section.content &&
              [section.title, section.keywords]
                .join(" ")
                .toLowerCase()
                .includes(filter)),
        )
    : current.sections;
  function search(value: string) {
    setQuery(value);
    body.current?.scrollTo({ top: 0 });
  }
  function startSearch() {
    expand(true);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
  }
  function clear(restoreFocus = false) {
    search("");
    expand(false);
    if (restoreFocus)
      requestAnimationFrame(() => {
        (input.current?.getClientRects().length
          ? input.current
          : findButton.current
        )?.focus();
      });
  }
  return (
    <AppRouteModal label="Settings" onClose={onClose}>
      <div
        className="relative flex min-h-0 flex-1"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.defaultPrevented) return;
          if (
            event.key === "/" &&
            !(event.target instanceof HTMLInputElement) &&
            !event.ctrlKey &&
            !event.metaKey
          ) {
            event.preventDefault();
            startSearch();
          }
          if (
            event.key === "Escape" &&
            event.target === input.current &&
            (expanded || query)
          ) {
            event.preventDefault();
            event.stopPropagation();
            clear(true);
          }
        }}
      >
        <nav
          aria-label="Settings categories"
          className="flex w-60 shrink-0 flex-col border-e bg-sidebar text-sidebar-foreground max-md:w-14"
        >
          <div className="px-2 pt-2">
            <SidebarMenuButton
              className="md:hidden justify-center max-md:h-11"
              ref={findButton}
              aria-label="Find a setting"
              onClick={startSearch}
            >
              <Search />
            </SidebarMenuButton>
            <div
              className={cn(
                "flex h-8 items-center gap-2 rounded-md border border-sidebar-border bg-background/50 px-2 py-1.5 text-sm font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-within:ring-2 focus-within:ring-ring",
                expanded
                  ? "max-md:absolute max-md:start-2 max-md:end-21 max-md:top-2 max-md:z-10 max-md:bg-sidebar"
                  : "max-md:hidden",
              )}
            >
              <Search className="size-4 shrink-0 text-sidebar-muted-foreground/80" />
              <input
                ref={input}
                type="text"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.nativeEvent.isComposing &&
                    results.length
                  ) {
                    e.preventDefault();
                    expand(false);
                    const target = body.current?.querySelector<HTMLElement>(
                      "[data-slot=settings-row] h3",
                    );
                    if (target) {
                      target.focus({ preventScroll: true });
                      target.scrollIntoView({ block: "nearest" });
                    }
                  }
                }}
                placeholder="Search settings"
                aria-label="Search settings"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-sidebar-muted-foreground"
              />
              {query || expanded ? (
                <Button
                  size="icon-micro"
                  variant="ghost-muted"
                  aria-label="Clear settings search"
                  onClick={() => clear(true)}
                >
                  <X className="size-3" />
                </Button>
              ) : (
                <Kbd>/</Kbd>
              )}
            </div>
          </div>
          <SidebarContent className="overflow-x-hidden">
            <SidebarGroup>
              <div
                className="flex flex-col gap-4"
                onKeyDown={handleSettingsSectionKeyDown}
              >
                {Array.from(
                  new Set(categories.map((category) => category.group)),
                ).map((group) => (
                  <div
                    key={group}
                    className="flex flex-col gap-1 max-md:not-first:border-t max-md:not-first:pt-3"
                  >
                    <div className="px-2 text-xs font-medium text-sidebar-muted-foreground max-md:sr-only">
                      {group}
                    </div>
                    <SidebarMenu aria-label={group}>
                      {categories.map(
                        ({ title, icon: Icon, group: rowGroup }, i) =>
                          group === rowGroup && (
                            <SidebarMenuItem key={title}>
                              <SidebarMenuButton
                                data-settings-section={title}
                                aria-label={title}
                                title={title}
                                className="max-md:h-11 max-md:justify-center dark:text-sidebar-muted-foreground data-[active=true]:text-sidebar-foreground! data-[active=true]:bg-sidebar-row-active"
                                aria-current={
                                  !filter && index === i ? "page" : undefined
                                }
                                isActive={!filter && index === i}
                                onClick={() => {
                                  select(i);
                                  clear();
                                }}
                              >
                                <Icon />
                                <span className="max-md:hidden">{title}</span>
                              </SidebarMenuButton>
                            </SidebarMenuItem>
                          ),
                      )}
                    </SidebarMenu>
                  </div>
                ))}
              </div>
            </SidebarGroup>
          </SidebarContent>
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center gap-3 border-b ps-5 pe-2">
            <WorkspaceBreadcrumb
              ariaLabel="Settings breadcrumb"
              className="min-w-0"
            >
              <WorkspaceBreadcrumbItem className="max-sm:hidden!">
                Settings
              </WorkspaceBreadcrumbItem>
              <WorkspaceBreadcrumbSeparator className="max-sm:hidden!" />
              <WorkspaceBreadcrumbItem current className="truncate">
                {filter ? "Search results" : current.title}
              </WorkspaceBreadcrumbItem>
            </WorkspaceBreadcrumb>
            <div className="ms-auto flex shrink-0 items-center gap-1">
              <ActionButton
                aria-label="Restore default settings"
                onClick={onReset}
                disabled={!canReset}
                variant="ghost"
              >
                <RotateCcw />
              </ActionButton>
              <ActionButton
                aria-label="Close settings"
                hint="Close (Esc)"
                variant="ghost"
                onClick={onClose}
              >
                <X />
              </ActionButton>
            </div>
          </header>
          <div
            ref={body}
            key={index}
            data-settings-page-scroll
            className="min-h-0 flex-1 overflow-y-auto"
          >
            <div className="mx-auto max-w-3xl space-y-6 px-3 py-4 sm:p-6 lg:p-8 [&_[data-slot=settings-row]_h3]:font-normal">
              {results.map((section) =>
                section.content ? (
                  <div key={section.title}>{section.content}</div>
                ) : (
                  <SettingsSection title={section.title} key={section.title}>
                    {section.rows.map((row) => (
                      <SettingsRow key={row.title} {...row} />
                    ))}
                  </SettingsSection>
                ),
              )}
              {!results.length && (
                <Empty size="compact" role="status">
                  <EmptyHeader>
                    <EmptyTitle>No matching settings</EmptyTitle>
                    <EmptyDescription>
                      Try a shorter search or choose a category.
                    </EmptyDescription>
                  </EmptyHeader>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => clear(true)}
                  >
                    Clear search
                  </Button>
                </Empty>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppRouteModal>
  );
}
