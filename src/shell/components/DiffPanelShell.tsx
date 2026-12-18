/* Adapted from apps/web/src/components/DiffPanelShell.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
import type { ReactNode } from "react";

import { cn } from "@/shell/lib/utils";

export type DiffPanelMode = "inline" | "sheet" | "sidebar" | "embedded";

function getDiffPanelHeaderRowClassName(mode: DiffPanelMode) {
  return cn(
    "@container/diff-header flex items-center justify-between gap-2",
    mode === "embedded" ? "px-2" : "px-4",
    "flex h-10 min-h-10 shrink-0 items-center border-b border-border/60 bg-background in-data-[preview-panel-mode=inline]:mb-3 in-data-[preview-panel-mode=inline]:h-7 in-data-[preview-panel-mode=inline]:min-h-7 in-data-[preview-panel-mode=inline]:border-b-transparent",
  );
}

export function DiffPanelShell(props: {
  mode: DiffPanelMode;
  header: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-full min-w-0 flex-col bg-background",
        props.mode === "inline"
          ? "w-[42vw] min-w-[360px] max-w-[560px] shrink-0 border-l border-border"
          : "w-full",
      )}
    >
      <div
        className={getDiffPanelHeaderRowClassName(props.mode)}
        data-surface-subheader
      >
        {props.header}
      </div>
      {props.children}
    </div>
  );
}
