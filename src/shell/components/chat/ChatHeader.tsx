/* Adapted from components/chat/ChatHeader.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
import { useState, useRef, type ReactNode } from "react";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "../ui/menu";
import { Input } from "../ui/input";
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
  title,
  rename,
  children,
  actions,
  onNew,
  onEmpty,
}: {
  space: string;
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
      onContextMenu={(event) => {
        if (editing || (event.target as HTMLElement).closest("[role=menu]"))
          return;
        event.preventDefault();
        titleButtonRef.current?.focus();
        setOpen(true);
      }}
      className={cn(
        "flex h-(--workspace-topbar-height) shrink-0 items-center gap-2 pr-3",
        visible ? "pl-5" : "pl-(--workspace-titlebar-content-left)",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <WorkspaceBreadcrumb
          ariaLabel="Decision breadcrumb"
          className="flex-1 overflow-clip [overflow-clip-margin:2px]"
        >
          <WorkspaceBreadcrumbItem className="hidden! lg:flex!">
            <button
              type="button"
              aria-label={"New decision in " + space}
              onClick={onNew}
              className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Folder size={14} />
              <WorkspaceBreadcrumbText>{space}</WorkspaceBreadcrumbText>
            </button>
          </WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator className="hidden! lg:flex!" />
          <WorkspaceBreadcrumbItem current className="min-w-10 flex-1">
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
                <MenuTrigger
                  render={
                    <button
                      type="button"
                      ref={titleButtonRef}
                      className="group/thread-title inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-sm text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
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
                  <WorkspaceBreadcrumbText>{title}</WorkspaceBreadcrumbText>
                  <ChevronDownIcon
                    aria-hidden
                    data-thread-title-chevron
                    className="size-3.5 shrink-0 text-muted-foreground transition-opacity sm:opacity-0 group-hover/thread-title:opacity-100 group-focus-visible/thread-title:opacity-100 group-data-popup-open/thread-title:opacity-100"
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
      </div>
      <div className="flex items-center gap-0.5 sm:gap-1">{children}</div>
    </header>
  );
}
