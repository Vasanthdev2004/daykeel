/* Adapted from Thesys, packages/react-ui/src/components/FollowUpItem/FollowUpItem.tsx @ ddaec48. MIT, see LICENSE.visuals. */
"use client";
import { forwardRef, type ReactNode, type ComponentProps } from "react";
import { Button } from "@/shell/components/ui/button";
import { cn } from "@/shell/lib/utils";
type FollowUpItemProps = Omit<ComponentProps<typeof Button>, "children"> & {
  text: ReactNode;
  icon?: ReactNode;
};
const FollowUpItem = forwardRef<HTMLButtonElement, FollowUpItemProps>(
  (props, ref) => {
    const { className, text, icon, ...rest } = props;
    return (
      <Button
        variant="outline"
        size="xs"
        ref={ref}
        className={cn(
          "decision-follow-up-item rounded-full px-3 text-xs! font-normal text-muted-foreground hover:text-foreground dark:bg-card/60",
          className,
        )}
        {...rest}
      >
        {text && <span className="decision-follow-up-item-text">{text}</span>}
        {icon && (
          <span className="decision-follow-up-item-icon flex items-center">
            {icon}
          </span>
        )}
      </Button>
    );
  },
);

FollowUpItem.displayName = "FollowUpItem";

export { FollowUpItem };
