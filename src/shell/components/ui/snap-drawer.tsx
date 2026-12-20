/* Adapted from Base UI v1.9.0, docs/src/app/(docs)/react/components/drawer/
 * demos/snap-points/tailwind/index.tsx. MIT, see LICENSE.interactions. */
"use client";

import { Drawer } from "@base-ui/react/drawer";
import { XIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";
import { cn } from "@/shell/lib/utils";
import { Button } from "./button";

const heights = [0.53, 0.92];

export function SnapDrawer({
  open,
  onClose,
  title,
  children,
  full = false,
  single = false,
  trigger,
  onOpen,
  initialFocus,
  finalFocus,
}: {
  open: boolean;
  onClose: (details: Drawer.Root.ChangeEventDetails) => void;
  title: string;
  children: ReactNode;
  full?: boolean;
  /** One full-height stop with a visible title and close action. */
  single?: boolean;
  trigger?: ReactElement;
  onOpen?: () => void;
  initialFocus?: Drawer.Popup.Props["initialFocus"];
  finalFocus?: () => HTMLElement | null;
}) {
  const [snap, setSnap] = useState<Drawer.Root.SnapPoint>(
    heights[full ? 1 : 0],
  );
  const expanded = single || snap === heights[1];
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) onOpen?.();
        else onClose(details);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) setSnap(heights[full ? 1 : 0]);
      }}
      snapPoints={single ? undefined : heights}
      snapPoint={single ? undefined : snap}
      onSnapPointChange={(value) => {
        if (value != null) setSnap(value);
      }}
    >
      {trigger && <Drawer.Trigger render={trigger} />}
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-(--z-sheet) bg-black/40 opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-200 data-swiping:duration-0 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Drawer.Viewport className="fixed inset-0 z-(--z-sheet) flex touch-none items-end justify-center">
          <Drawer.Popup
            data-slot="snap-drawer"
            data-expanded={expanded}
            initialFocus={initialFocus}
            finalFocus={finalFocus}
            className={cn(
              "relative flex h-[94dvh] max-h-[calc(100dvh-var(--safe-area-inset-top,env(safe-area-inset-top,0px))-0.5rem)] w-full max-w-xl touch-none flex-col overflow-visible rounded-t-3xl border-t border-border bg-background text-foreground shadow-xl outline-none",
              "[padding-bottom:max(0px,calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] [transform:translateY(calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-swiping:duration-0",
              single &&
                "h-[92dvh] ps-[var(--safe-area-inset-left,env(safe-area-inset-left,0px))] pe-[var(--safe-area-inset-right,env(safe-area-inset-right,0px))]",
              "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-12 after:bg-inherit data-ending-style:[transform:translateY(calc(100%+2px))] data-starting-style:[transform:translateY(calc(100%+2px))] data-starting-style:pb-0 data-ending-style:pb-0",
            )}
          >
            {single ? (
              <div className="flex shrink-0 items-center gap-2 ps-4 pe-2 py-1">
                <Drawer.Title className="flex-1 font-semibold">
                  {title}
                </Drawer.Title>
                <Drawer.Close
                  aria-label="Close"
                  render={
                    <Button
                      variant="ghost-muted"
                      size="icon-xl"
                      className="size-11 rounded-full border-0"
                    />
                  }
                >
                  <XIcon />
                </Drawer.Close>
              </div>
            ) : (
              <>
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
              </>
            )}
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
