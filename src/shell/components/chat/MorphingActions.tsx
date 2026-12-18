/* Adapted from ibelick/motion-primitives, components/core/morphing-popover.tsx
   @ 120f64f6ca60348e251f929e9c81f11ccbe45eda. MIT, see LICENSE.composer. */
"use client";

import { Plus } from "lucide-react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { useId, useLayoutEffect, useState, type ReactNode } from "react";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";

const transition: Transition = { type: "spring", bounce: 0, duration: 0.22 };

export function MorphingActions({ children }: { children: ReactNode }) {
  const uniqueId = useId();
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const sharedId = reduced ? undefined : "popover-trigger-" + uniqueId;

  // Only the backdrop shares geometry. The Base UI menu always owns focus,
  // keyboard navigation, collision handling and dismissal in its portal.
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            className="order-first isolate rounded-full max-sm:size-9 max-sm:mx-1"
            aria-label="Composer actions"
          />
        }
      >
        <motion.span
          aria-hidden
          layoutId={sharedId}
          className="pointer-events-none absolute inset-0 -z-1 bg-foreground/6"
          style={{ borderRadius: 24 }}
          transition={transition}
        />
        <motion.span
          className="flex"
          aria-hidden
          initial={false}
          animate={{ rotate: open && !reduced ? 45 : 0 }}
          transition={{ duration: reduced ? 0 : 0.16 }}
        >
          <Plus />
        </motion.span>
      </MenuTrigger>
      <MenuPopup
        side="top"
        sideOffset={8}
        align="start"
        className="isolate min-w-56 rounded-xl border-0! bg-transparent! shadow-none! backdrop-filter-none! max-sm:min-w-60"
      >
        <PositionedMenu sharedId={sharedId}>{children}</PositionedMenu>
      </MenuPopup>
    </Menu>
  );
}

function PositionedMenu({
  children,
  sharedId,
}: {
  children: ReactNode;
  sharedId?: string;
}) {
  const [positioned, setPositioned] = useState(!sharedId);
  useLayoutEffect(() => {
    if (!sharedId) return;
    // The portal is mounted at (0, 0). Base UI positions it in a layout
    // effect. Start the shared projection only after that measurement.
    const frame = requestAnimationFrame(() => setPositioned(true));
    return () => cancelAnimationFrame(frame);
  }, [sharedId]);

  return (
    <>
      {positioned && (
        <motion.div
          aria-hidden
          layoutId={sharedId}
          className="dropdown-glass pointer-events-none absolute inset-0 -z-1 shadow-[0_16px_40px_-18px_rgb(0_0_0/55%)] dark:shadow-[0_18px_44px_-18px_rgb(0_0_0/80%)]"
          style={{ borderRadius: 14 }}
          transition={transition}
        />
      )}
      <motion.div
        initial={false}
        animate={{ opacity: positioned ? 1 : 0, y: positioned ? 0 : 4 }}
        transition={{ duration: 0.1, delay: 0.11 }}
        className="[&_[role=menuitem]]:rounded-lg [&_[role=menuitem]]:px-2.5 [&_[role=menuitem]]:min-h-8 max-sm:[&_[role=menuitem]]:min-h-11 max-sm:[&_[role=menuitem]]:gap-3 max-sm:[&_[role=menuitem]]:text-sm"
      >
        {children}
      </motion.div>
    </>
  );
}
