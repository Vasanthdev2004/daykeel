/* Adapted from apps/web/src/components/AppRouteModal.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useRef, type ReactNode } from "react";
import { cn } from "../lib/utils";
import { DialogBackdrop } from "./ui/dialog";

export function AppRouteModal({
  label,
  children,
  onClose,
  onBack,
  fullScreen = false,
}: {
  label: string;
  children: ReactNode;
  onClose: () => void;
  /** A nested page can consume Escape (including the Android Back gesture). */
  onBack?: () => boolean;
  fullScreen?: boolean;
}) {
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open, details) => {
        if (open) return;
        if (
          details.reason === "escape-key" &&
          onBack &&
          (details.event.repeat || onBack())
        ) {
          details.cancel();
          return;
        }
        onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogBackdrop />
        <DialogPrimitive.Viewport
          className={cn(
            "fixed inset-0 z-50 flex items-center justify-center",
            !fullScreen && "md:p-6 lg:p-10",
          )}
        >
          <DialogPrimitive.Popup
            ref={popupRef}
            initialFocus={popupRef}
            aria-label={label}
            data-slot="dialog-popup"
            data-app-modal=""
            style={{
              paddingTop:
                "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))",
              paddingInline: fullScreen
                ? "var(--safe-area-inset-left, env(safe-area-inset-left, 0px)) var(--safe-area-inset-right, env(safe-area-inset-right, 0px))"
                : undefined,
            }}
            className={cn(
              "relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden bg-background text-foreground outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:scale-[0.985] data-ending-style:opacity-0 data-starting-style:scale-[0.985] data-starting-style:opacity-0",
              fullScreen
                ? "pb-safe"
                : "md:max-h-[60rem] md:max-w-[80rem] md:rounded-2xl md:border md:shadow-2xl/40",
            )}
          >
            {children}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
