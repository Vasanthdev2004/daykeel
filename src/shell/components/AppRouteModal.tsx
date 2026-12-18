/* Adapted from apps/web/src/components/AppRouteModal.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useRef, type ReactNode } from "react";
import { DialogBackdrop } from "./ui/dialog";

export function AppRouteModal({
  label,
  children,
  onClose,
}: {
  label: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogBackdrop />
        <DialogPrimitive.Viewport className="fixed inset-0 z-50 flex items-center justify-center sm:p-6 lg:p-10">
          <DialogPrimitive.Popup
            ref={popupRef}
            initialFocus={popupRef}
            aria-label={label}
            data-slot="dialog-popup"
            data-app-modal=""
            style={{
              paddingTop:
                "var(--safe-area-inset-top, env(safe-area-inset-top, 0px))",
            }}
            className="relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden bg-background max-sm:pb-safe text-foreground outline-none transition-[opacity,scale] duration-150 ease-out data-ending-style:scale-[0.985] data-ending-style:opacity-0 data-starting-style:scale-[0.985] data-starting-style:opacity-0 sm:max-h-[60rem] sm:max-w-[80rem] sm:rounded-2xl sm:border sm:shadow-2xl/40"
          >
            {children}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
