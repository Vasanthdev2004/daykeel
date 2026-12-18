/* Adapted from Base UI v1.9.0, docs/src/app/(docs)/react/components/drawer/
 * demos/snap-points/tailwind/index.tsx. MIT, see LICENSE.interactions. */
"use client";

import { Drawer } from "@base-ui/react/drawer";
import { type ReactNode, useState } from "react";
import { cn } from "@/shell/lib/utils";

const heights = [0.53, 0.92];

export function SnapDrawer({
  open,
  onClose,
  title,
  children,
  full = false,
  finalFocus,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  full?: boolean;
  finalFocus?: () => HTMLElement | null;
}) {
  const [snap, setSnap] = useState<Drawer.Root.SnapPoint>(
    heights[full ? 1 : 0],
  );
  const expanded = snap === heights[1];
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setSnap(heights[full ? 1 : 0]);
      }}
      snapPoints={heights}
      snapPoint={snap}
      onSnapPointChange={(value) => {
        if (value != null) setSnap(value);
      }}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-(--z-sheet) bg-black/40 opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-200 data-swiping:duration-0 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Drawer.Viewport className="fixed inset-0 z-(--z-sheet) flex touch-none items-end justify-center">
          <Drawer.Popup
            data-slot="snap-drawer"
            data-expanded={expanded}
            finalFocus={finalFocus}
            className={cn(
              "relative flex h-[94dvh] max-h-[calc(100dvh-var(--safe-area-inset-top,env(safe-area-inset-top,0px))-0.5rem)] w-full max-w-xl touch-none flex-col overflow-visible rounded-t-3xl border-t border-border bg-background text-foreground shadow-xl outline-none",
              "[padding-bottom:max(0px,calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] [transform:translateY(calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-swiping:duration-0",
              "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-inherit data-ending-style:[transform:translateY(calc(100%+2px))] data-starting-style:[transform:translateY(calc(100%+2px))] data-starting-style:pb-0 data-ending-style:pb-0",
            )}
          >
            <Drawer.Title className="sr-only">{title}</Drawer.Title>
            <button
              type="button"
              aria-label={expanded ? "Collapse sheet" : "Expand sheet"}
              aria-expanded={expanded}
              onClick={() => setSnap(heights[expanded ? 0 : 1])}
              className="mx-auto flex h-7 w-24 shrink-0 touch-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className="h-1.5 w-10 rounded-full bg-muted-foreground/45"
              />
            </button>
            <Drawer.Content
              className="min-h-0 flex-1 touch-auto overflow-y-auto overscroll-contain pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px))]"
              onFocusCapture={(e) => {
                if (e.target.matches("input:not([type=range]),textarea"))
                  setSnap(heights[1]);
              }}
            >
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
