/* Adapted from apps/web/src/components/chat/ChatHeader.tsx and
   apps/mobile/src/features/{home/HomeScreen,threads/ThreadHeader}.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. */
import { useState, useRef, type ReactNode } from "react";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "../ui/menu";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Pencil, Folder, ChevronDownIcon } from "lucide-react";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbText,
  WorkspaceBreadcrumbSeparator,
} from "../WorkspaceBreadcrumb";
import { useSidebarVisibility } from "../ui/sidebar";
import { cn } from "../../lib/utils";

export function ChatHeader({
  space,
  section,
  workspaceMenu,
  title,
  rename,
  children,
  actions,
  onNew,
  onEmpty,
}: {
  space: string;
  section: string;
  workspaceMenu?: ReactNode;
  title: string;
  rename: (s: string) => void;
  children: ReactNode;
  actions: ReactNode;
  onNew: () => void;
  onEmpty: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const titleButtonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  function startRename() {
    setOpen(false);
    setEditing(true);
  }
  const visible = useSidebarVisibility();
  return (
    <header
      data-work-header=""
      onContextMenu={(event) => {
        if (
          workspaceMenu ||
          editing ||
          (event.target as HTMLElement).closest("[role=menu]")
        )
          return;
        event.preventDefault();
        titleButtonRef.current?.focus();
        setOpen(true);
      }}
      className={cn(
        "flex h-(--workspace-topbar-height) shrink-0 items-center gap-1 border-b border-border/70 pr-1 md:gap-2 md:pr-3",
        visible ? "pl-5" : "pl-(--workspace-titlebar-content-left) max-md:pl-4",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        {workspaceMenu ? (
          <>
            <h2 className="shrink-0 text-xl font-semibold tracking-tight">
              {section}
            </h2>
            {workspaceMenu}
          </>
        ) : (
          <WorkspaceBreadcrumb
            ariaLabel="Decision breadcrumb"
            className="flex-1 overflow-clip [overflow-clip-margin:2px]"
          >
            <WorkspaceBreadcrumbItem className="hidden! max-w-[40%] xl:flex!">
              <Button
                variant="ghost-muted"
                size="sm"
                aria-label={"New decision in " + space}
                onClick={onNew}
                className="min-w-0 max-w-full px-1"
              >
                <Folder className="size-3.5" />
                <WorkspaceBreadcrumbText title={space}>
                  {space}
                </WorkspaceBreadcrumbText>
              </Button>
            </WorkspaceBreadcrumbItem>
            <WorkspaceBreadcrumbSeparator className="hidden! xl:flex!" />
            <WorkspaceBreadcrumbItem
              current
              className="relative min-w-10 flex-1"
            >
              {editing ? (
                <Input
                  unstyled
                  size="compact"
                  onFocus={(e) => e.currentTarget.select()}
                  autoFocus
                  maxLength={42}
                  defaultValue={title}
                  aria-label="Decision name"
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      requestAnimationFrame(() =>
                        titleButtonRef.current?.focus(),
                      );
                    }
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      e.currentTarget.value = title;
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={(e) => {
                    setEditing(false);
                    const s = e.target.value.trim();
                    if (!s) onEmpty();
                    else if (s !== title) rename(s);
                  }}
                  className="min-w-0 flex-1 rounded-sm bg-transparent text-sm font-medium text-foreground outline-none ring-1 ring-inset ring-ring/50 focus:ring-ring"
                />
              ) : (
                <Menu open={open} onOpenChange={setOpen} modal={false}>
                  <span className="pointer-events-none absolute start-px bottom-0.5 z-10 max-w-full truncate text-xs leading-4 font-normal text-muted-foreground md:hidden">
                    {space}
                  </span>
                  <MenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="sm"
                        ref={titleButtonRef}
                        className="group/thread-title h-11 min-w-0 max-w-full justify-start gap-1 px-0 text-left text-sm max-md:pb-4 max-md:text-base max-md:font-semibold sm:h-11 md:h-8 md:px-1"
                      />
                    }
                    aria-label={"Decision actions for " + title}
                    title={title}
                    onDoubleClick={startRename}
                    onKeyDown={(e) => {
                      if (e.key === "F2") {
                        e.preventDefault();
                        startRename();
                      }
                    }}
                  >
                    <WorkspaceBreadcrumbText className="max-md:py-0! max-md:[text-box:normal]">
                      {title}
                    </WorkspaceBreadcrumbText>
                    <ChevronDownIcon
                      aria-hidden
                      data-thread-title-chevron
                      className="size-3.5 shrink-0 text-muted-foreground transition-opacity md:opacity-0 group-hover/thread-title:opacity-100 group-focus-visible/thread-title:opacity-100 group-data-popup-open/thread-title:opacity-100"
                    />
                  </MenuTrigger>
                  <MenuPopup align="start" className="min-w-52">
                    <MenuItem onClick={startRename}>
                      <Pencil /> Rename decision
                    </MenuItem>
                    <MenuSeparator />
                    {actions}
                  </MenuPopup>
                </Menu>
              )}
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
        )}
      </div>
      <div
        data-work-actions=""
        className={cn("flex items-center md:gap-1", editing && "max-md:hidden")}
      >
        {children}
      </div>
    </header>
  );
}
