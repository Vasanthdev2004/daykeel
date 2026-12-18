/* Adapted from apps/web/src/components/chat/ProposedPlanCard.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Badge } from "./badge";

export function Card({
  title,
  badge,
  actions,
  children,
  className,
  ...props
}: Omit<ComponentProps<"section">, "title"> & {
  title: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section
      data-slot="card"
      className={cn(
        "rounded-2xl border border-border/80 bg-card/70 p-4 sm:p-5",
        className,
      )}
      {...props}
    >
      <div
        data-slot="card-header"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          {typeof badge === "string" ? (
            <Badge variant="secondary">{badge}</Badge>
          ) : (
            badge
          )}
          <h3
            className="truncate text-sm font-medium text-foreground"
            dir="auto"
          >
            {title}
          </h3>
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <div data-slot="card-content" className="mt-4">
        {children}
      </div>
    </section>
  );
}
