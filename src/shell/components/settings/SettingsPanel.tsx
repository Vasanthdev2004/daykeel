/* Desktop follows apps/web/src/routes/_chat.settings.tsx and SettingsSidebarNav.
   Phone follows apps/mobile/src/features/settings/{SettingsRouteScreen,components/SettingsScreen}
   and apps/mobile/src/components/ui/{ListSection,ListRowLayout,AppBar.android}
   @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ChevronRight,
  CircleX,
  RotateCcw,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../ui/input-group";
import { SettingsGroup } from "./SettingsGroup";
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
  compact,
  initialCategory,
  onClose,
  onReset,
  canReset,
}: {
  categories: SettingsCategory[];
  compact: boolean;
  initialCategory?: string;
  onClose: () => void;
  onReset: () => void;
  canReset: boolean;
}) {
  const [page, setPage] = useState(initialCategory);
  const [query, setQuery] = useState("");
  const [expanded, expand] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const listScroll = useRef(0);
  const selected = categories.find((category) => category.title === page);
  const current = selected ?? categories[0];
  const list = compact && !selected;
  const searching = list && (expanded || !!query);
  const filter = query.trim().toLowerCase();
  const groups = Array.from(
    new Set(categories.map((category) => category.group)),
  );
  // Phones filter the index. Desktop keeps its editable cross-category results.
  const matches = !filter
    ? categories
    : categories
        .map((category) => ({
          ...category,
          sections: category.sections.flatMap((section) => {
            if (
              [category.title, section.title, section.keywords]
                .join(" ")
                .toLowerCase()
                .includes(filter)
            )
              return [section];
            const rows = section.rows.filter((row) =>
              [row.title, row.description]
                .join(" ")
                .toLowerCase()
                .includes(filter),
            );
            return rows.length ? [{ ...section, rows }] : [];
          }),
        }))
        .filter((category) => category.sections.length > 0);
  const results =
    !compact && filter
      ? matches.flatMap((category) => category.sections)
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
    if (compact && !input.current) {
      parkFocus();
      setPage(undefined);
    }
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
  function choose(category: SettingsCategory) {
    if (!compact) {
      setPage(category.title);
      clear();
      return;
    }
    listScroll.current = body.current?.scrollTop ?? 0;
    const match = filter && category.sections[0].rows[0]?.title;
    parkFocus();
    setPage(category.title);
    requestAnimationFrame(() => {
      const target =
        match &&
        Array.from(
          body.current?.querySelectorAll<HTMLElement>("[data-setting]") ?? [],
        ).find((row) => row.dataset.setting === match);
      if (target) {
        target.querySelector("h3")?.focus({ preventScroll: true });
        target.scrollIntoView({ block: "nearest" });
      } else {
        heading.current?.focus({ preventScroll: true });
      }
    });
  }
  function back() {
    if (selected) {
      parkFocus();
      setPage(undefined);
      requestAnimationFrame(() => {
        const scroller = body.current;
        if (!scroller) return;
        scroller.scrollTop = listScroll.current;
        const opener = Array.from(
          scroller.querySelectorAll<HTMLElement>("[data-settings-section]"),
        ).find((item) => item.dataset.settingsSection === selected.title);
        opener?.focus({ preventScroll: true });
        opener?.scrollIntoView({ block: "nearest" });
      });
      return true;
    }
    if (searching) {
      clear(true);
      return true;
    }
    return false;
  }
  const searchField = (
    <InputGroup
      className={cn(compact && "h-11 rounded-full before:rounded-full")}
    >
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
          if (list && matches.length) {
            choose(matches[0]);
            return;
          }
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
        {query ? (
          <Button
            size="icon-xs"
            className={cn(compact && "size-10")}
            variant="ghost-muted"
            aria-label="Clear settings search"
            onClick={() => {
              search("");
              input.current?.focus();
            }}
          >
            <CircleX />
          </Button>
        ) : (
          !compact && <Kbd>/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
  return (
    <AppRouteModal
      label="Settings"
      fullScreen={compact}
      onClose={onClose}
      onBack={compact ? back : undefined}
    >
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
                  {groups.map((group) => (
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
                                    !filter && current.title === title
                                      ? "page"
                                      : undefined
                                  }
                                  isActive={!filter && current.title === title}
                                  onClick={() => choose(categories[i])}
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
          <header
            className={cn(
              "flex shrink-0 items-center px-2",
              compact ? "h-14 gap-1" : "h-12 gap-3 border-b ps-5",
            )}
          >
            {compact ? (
              <>
                {(!list || searching) && (
                  <ActionButton
                    size="icon-xl"
                    variant="ghost"
                    className="size-11 rounded-full"
                    aria-label={
                      searching ? "Close settings search" : "Back to settings"
                    }
                    onClick={back}
                  >
                    <ArrowLeft className="size-5" />
                  </ActionButton>
                )}
                {searching ? (
                  searchField
                ) : (
                  <h2
                    tabIndex={-1}
                    ref={heading}
                    className={`min-w-0 truncate text-xl font-semibold tracking-tight outline-none ${list ? "ps-3" : "ps-1"}`}
                  >
                    {list ? "Settings" : current.title}
                  </h2>
                )}
              </>
            ) : (
              <WorkspaceBreadcrumb
                ariaLabel="Settings breadcrumb"
                className="min-w-0"
              >
                <WorkspaceBreadcrumbItem>Settings</WorkspaceBreadcrumbItem>
                <WorkspaceBreadcrumbSeparator />
                <WorkspaceBreadcrumbItem current className="truncate">
                  {filter ? "Search results" : current.title}
                </WorkspaceBreadcrumbItem>
              </WorkspaceBreadcrumb>
            )}
            {!searching && (
              <div className="ms-auto flex shrink-0 items-center gap-1">
                {list && (
                  <Button
                    ref={findButton}
                    size="icon-xl"
                    variant="ghost"
                    aria-label="Find a setting"
                    className="size-11 rounded-full"
                    onClick={startSearch}
                  >
                    <Search className="size-5" />
                  </Button>
                )}
                {(!compact || (list && canReset)) && (
                  <ActionButton
                    className={cn(compact && "size-11 rounded-full")}
                    aria-label="Restore default settings"
                    onClick={onReset}
                    disabled={!canReset}
                    variant="ghost"
                  >
                    <RotateCcw />
                  </ActionButton>
                )}
                <ActionButton
                  className={cn(compact && "size-11 rounded-full")}
                  aria-label="Close settings"
                  hint={compact ? "Close settings" : "Close (Esc)"}
                  variant="ghost"
                  onClick={onClose}
                >
                  <X className={cn(compact && "size-5")} />
                </ActionButton>
              </div>
            )}
          </header>
          <div
            ref={body}
            key={list ? "list" : current.title}
            data-settings-page-scroll
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            <div
              className={cn(
                "mx-auto max-w-3xl space-y-6 [&_[data-slot=settings-row]_h3]:font-normal",
                compact
                  ? [
                      "px-5 pt-4 pb-9 max-[360px]:px-4",
                      "[&_[data-slot=settings-row]_h3]:text-base [&_[data-slot=settings-row]_p]:text-[13px]",
                      "[&_[data-slot=settings-group]]:rounded-3xl [&_[data-slot=settings-group]]:bg-card [&_[data-slot=settings-group]]:shadow-none",
                    ]
                  : "p-6 lg:p-8",
              )}
            >
              {list ? (
                <nav
                  aria-label="Settings categories"
                  className="space-y-4"
                  onKeyDown={handleSettingsSectionKeyDown}
                >
                  {groups.map((group) => {
                    const entries = matches.filter(
                      (category) => category.group === group,
                    );
                    if (!entries.length) return null;
                    return (
                      <section
                        key={group}
                        aria-label={group}
                        className="space-y-2"
                      >
                        <h3 className="px-4 text-[13px] font-medium text-muted-foreground">
                          {group}
                        </h3>
                        <SettingsGroup
                          divided={false}
                          className="rounded-3xl border-0 bg-card shadow-none light:ring-1 light:ring-border/60"
                        >
                          {entries.map((category) => {
                            const { title, icon: Icon, sections } = category;
                            const match =
                              filter && !title.toLowerCase().includes(filter)
                                ? sections[0].rows[0]?.title
                                : undefined;
                            return (
                              <Button
                                key={title}
                                data-settings-section={title}
                                variant="ghost"
                                size="multiline"
                                className="min-h-14 w-full justify-start gap-3 rounded-none px-4 py-3 text-left text-base font-normal first:rounded-t-3xl last:rounded-b-3xl sm:min-h-14 sm:text-base pointer-coarse:after:inset-x-0"
                                onClick={() => choose(category)}
                              >
                                <Icon
                                  aria-hidden
                                  className="size-[22px] text-foreground/85"
                                  strokeWidth={1.8}
                                />
                                <span className="min-w-0 flex-1">
                                  {title}
                                  {match && (
                                    <span className="mt-0.5 block text-sm text-muted-foreground">
                                      {match}
                                    </span>
                                  )}
                                </span>
                                <ChevronRight
                                  aria-hidden
                                  className="size-4 text-icon-muted"
                                />
                              </Button>
                            );
                          })}
                        </SettingsGroup>
                      </section>
                    );
                  })}
                </nav>
              ) : (
                results.map((section) =>
                  section.content ? (
                    <div key={section.title}>{section.content}</div>
                  ) : (
                    <SettingsSection
                      title={section.title}
                      compact={compact}
                      key={section.title}
                    >
                      {section.rows.map((row) => (
                        <SettingsRow
                          key={row.title}
                          data-setting={row.title}
                          {...row}
                        />
                      ))}
                    </SettingsSection>
                  ),
                )
              )}
              {(list ? !matches.length : !results.length) && (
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
