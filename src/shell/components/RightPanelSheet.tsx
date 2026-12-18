/* Adapted from apps/web/src/components/RightPanelSheet.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
import { type ReactNode } from "react";

import { SnapDrawer } from "./ui/snap-drawer";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "./ui/sheet";

export function RightPanelSheet(props: {
  animationDurationMs: number;
  children: ReactNode;
  open: boolean;
  onClose: () => void;
}) {
  const phone = useMediaQuery("max-sm");
  if (phone)
    return (
      <SnapDrawer
        full
        open={props.open}
        onClose={props.onClose}
        title="Workspace panel"
      >
        {props.children}
      </SnapDrawer>
    );
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open, eventDetails) => {
        if (open) return;
        // Base UI's dismiss handler fires on held Esc repeats after a nested popup closes.
        if (eventDetails.reason === "escape-key" && eventDetails.event.repeat) {
          return eventDetails.cancel();
        }
        props.onClose();
      }}
    >
      <SheetPopup
        transitionDurationMs={props.animationDurationMs}
        side="right"
        showCloseButton={false}
        keepMounted
        className="w-[min(42vw,28rem)] min-w-80 max-w-[28rem] max-[760px]:w-[min(88vw,24rem)] max-[760px]:min-w-0"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Workspace panel</SheetTitle>
        </SheetHeader>
        {props.children}
      </SheetPopup>
    </Sheet>
  );
}
