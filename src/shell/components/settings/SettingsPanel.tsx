/* Adapted from routes/_chat.settings.tsx, settings/SettingsSidebarNav.tsx
   and settings/SettingsBreadcrumb.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { CircleX, RotateCcw, Search, X, type LucideIcon } from "lucide-react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../ui/input-group";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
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
  const compact = useMediaQuery("max-md");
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
  const current = categories[index] ?? categories[0];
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
  // Move focus before removing its owner, so Base UI won't reclaim it for
  // the dialog when the header switches between the search field and Find.
  function parkFocus() {
    body.current
      ?.closest<HTMLElement>("[role=dialog]")
      ?.focus({ preventScroll: true });
  }
  function startSearch() {
    if (compact && !input.current) parkFocus();
    expand(true);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
  }
  // The dialog itself has focus when first opened, before any child control.
  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key !== "/" ||
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !(event.target instanceof HTMLElement) ||
      event.target.matches("input, textarea") ||
      event.target.isContentEditable ||
      event.target.closest("[role=dialog]") !==
        body.current?.closest("[role=dialog]")
    )
      return;
    event.preventDefault();
    startSearch();
  });
  useEffect(() => {
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, []);
  function clear(restoreFocus = false) {
    if (restoreFocus) parkFocus();
    search("");
    expand(false);
    if (restoreFocus)
      requestAnimationFrame(() => {
        (input.current ?? findButton.current)?.focus();
      });
  }
  function choose(i: number) {
    select(i);
    clear();
  }
  const searchField = (
    <InputGroup className="max-md:h-11">
      <InputGroupAddon>
        <Search aria-hidden className="text-muted-foreground" />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.defaultPrevented) return;
          if (event.key === "Escape" && (expanded || query)) {
            event.preventDefault();
            event.stopPropagation();
            clear(true);
            return;
          }
          if (event.key !== "Enter") return;
          event.preventDefault();
          const target = body.current?.querySelector<HTMLElement>(
            "[data-slot=settings-row] h3, [data-slot=empty] button",
          );
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: "nearest" });
        }}
        placeholder="Search settings"
        aria-label="Search settings"
        autoComplete="off"
        enterKeyHint="search"
      />
      <InputGroupAddon align="inline-end">
        {query || compact ? (
          <Button
            size="icon-xs"
            className="max-md:size-10"
            variant="ghost-muted"
            aria-label="Clear settings search"
            onClick={() => clear(true)}
          >
            <CircleX />
          </Button>
        ) : (
          <Kbd>/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
  return (
    <AppRouteModal label="Settings" onClose={onClose}>
      <div className="relative flex min-h-0 flex-1">
        {!compact && (
          <nav
            aria-label="Settings categories"
            className="flex w-60 shrink-0 flex-col border-e bg-sidebar text-sidebar-foreground"
          >
            <div className="px-2 pt-2">{searchField}</div>
            <SidebarContent className="overflow-x-hidden">
              <SidebarGroup>
                <div
                  className="flex flex-col gap-4"
                  onKeyDown={handleSettingsSectionKeyDown}
                >
                  {Array.from(
                    new Set(categories.map((category) => category.group)),
                  ).map((group) => (
                    <div key={group} className="flex flex-col gap-1">
                      <div className="px-2 text-xs font-medium text-sidebar-muted-foreground">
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
                                  className="dark:text-sidebar-muted-foreground data-[active=true]:text-sidebar-foreground! data-[active=true]:bg-sidebar-row-active"
                                  aria-current={
                                    !filter && index === i ? "page" : undefined
                                  }
                                  isActive={!filter && index === i}
                                  onClick={() => choose(i)}
                                >
                                  <Icon />
                                  <span>{title}</span>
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
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-2 ps-3 pe-2 md:h-12 md:gap-3 md:border-b md:ps-5">
            {compact ? (
              expanded || query ? (
                searchField
              ) : (
                <h2 className="ps-1 text-lg font-semibold tracking-tight">
                  Settings
                </h2>
              )
            ) : (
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
            )}
            <div className="ms-auto flex shrink-0 items-center gap-1">
              {compact && !expanded && !query && (
                <Button
                  ref={findButton}
                  size="sm-touch"
                  variant="ghost-muted"
                  aria-label="Find a setting"
                  className="text-sm"
                  onClick={startSearch}
                >
                  <Search /> Find
                </Button>
              )}
              <ActionButton
                className="max-md:size-11"
                aria-label="Restore default settings"
                onClick={onReset}
                disabled={!canReset}
                variant="ghost"
              >
                <RotateCcw />
              </ActionButton>
              <ActionButton
                className="max-md:size-11"
                aria-label="Close settings"
                hint="Close (Esc)"
                variant="ghost"
                onClick={onClose}
              >
                <X />
              </ActionButton>
            </div>
          </header>
          {compact && (
            <nav
              aria-label="Settings categories"
              className="shrink-0 border-b px-2 pb-2"
              onKeyDown={handleSettingsSectionKeyDown}
            >
              <ToggleGroup
                aria-label="Choose a settings category"
                variant="default"
                className="grid w-full grid-cols-6 gap-1 min-[610px]:flex"
                value={filter ? [] : [current.title]}
                onValueChange={([title]) => {
                  if (!title) return clear();
                  const i = categories.findIndex((c) => c.title === title);
                  if (i >= 0) choose(i);
                }}
              >
                {categories.map(({ title }, i) => (
                  <Toggle
                    key={title}
                    data-settings-section={title}
                    className={
                      "h-11 grow px-1 text-[13px] text-muted-foreground data-pressed:bg-foreground/10 data-pressed:text-foreground data-pressed:font-semibold sm:h-11 " +
                      (categories.length === 5 && i >= 3
                        ? "col-span-3"
                        : "col-span-2")
                    }
                    value={title}
                    aria-label={title}
                    aria-current={
                      !filter && current.title === title ? "page" : undefined
                    }
                  >
                    {title === "Keyboard shortcuts"
                      ? "Shortcuts"
                      : title === "Data and privacy" && categories.length > 5
                        ? "Privacy"
                        : title}
                  </Toggle>
                ))}
              </ToggleGroup>
            </nav>
          )}
          <div
            ref={body}
            key={index}
            data-settings-page-scroll
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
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
                    size="sm-touch"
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
