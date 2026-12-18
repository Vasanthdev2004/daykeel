/* Adapted from apps/web/src/components/ui/skeleton.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/shell/lib/utils";

const skeletonVariants = cva(
  "bg-muted-foreground/15 motion-safe:animate-skeleton",
  {
    variants: {
      shape: {
        block: "rounded-sm",
        card: "rounded-lg",
        pill: "rounded-full",
      },
    },
    defaultVariants: { shape: "block" },
  },
);

function Skeleton({
  className,
  shape,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof skeletonVariants>) {
  return (
    <div
      className={cn(skeletonVariants({ shape }), className)}
      data-slot="skeleton"
      {...props}
    />
  );
}

export { Skeleton };
