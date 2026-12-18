"use client";
import type { ComponentProps } from "react";
import { Button } from "./button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./tooltip";

export function ActionButton({
  children,
  hint,
  ...props
}: ComponentProps<typeof Button> & { "aria-label": string; hint?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size="icon-sm" variant="ghost-muted" {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup>{hint ?? props["aria-label"]}</TooltipPopup>
    </Tooltip>
  );
}
