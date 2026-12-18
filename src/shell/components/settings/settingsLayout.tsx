/* Adapted from apps/web/src/components/settings/settingsLayout.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";
import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Undo2Icon } from "lucide-react";
import { cn } from "../../lib/utils";
import { ActionButton } from "../ui/action-button";
import { SettingsGroup } from "./SettingsGroup";
export function SettingsSection({
  title,
  hideTitle = false,
  compact = false,
  icon,
  titleAction,
  headerAction,
  description,
  variant = "grouped",
  children,
  className,
  ...sectionProps
}: Omit<ComponentPropsWithoutRef<"section">, "title"> & {
  title: ReactNode;
  hideTitle?: boolean;
  compact?: boolean;
  icon?: ReactNode;
  titleAction?: ReactNode;
  headerAction?: ReactNode;
  /** A line under the title on what the section is for, when its rows don't say. */
  description?: ReactNode;
  variant?: "grouped" | "plain";
  children: ReactNode;
}) {
  return (
    <section
      {...sectionProps}
      tabIndex={sectionProps.id ? -1 : sectionProps.tabIndex}
      className={cn(
        !hideTitle && (compact ? "space-y-1.5" : "space-y-2.5"),
        className,
      )}
    >
      {hideTitle ? (
        <h2 className="sr-only">{title}</h2>
      ) : (
        <div
          data-settings-scroll-target
          className={cn(
            "flex flex-wrap items-start justify-between gap-x-4 gap-y-1",
            compact ? "px-1" : "min-h-7 px-3 sm:px-4",
          )}
        >
          <div className="flex min-w-0 items-center gap-1">
            <h2
              className={cn(
                "flex items-center gap-2",
                compact
                  ? "text-xs font-medium text-muted-foreground"
                  : "min-h-7 text-base font-semibold text-foreground",
              )}
            >
              {icon}
              <span dir={"auto"}>{title}</span>
            </h2>
            {titleAction}
          </div>
          {headerAction ? (
            <div className="flex min-h-7 min-w-7 items-center justify-end">
              {headerAction}
            </div>
          ) : null}
          {description ? (
            <p className="w-full text-xs text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
      )}
      <SettingsGroup
        data-settings-scroll-target={hideTitle ? "" : undefined}
        variant={variant}
      >
        {children}
      </SettingsGroup>
    </section>
  );
}
export function SettingsRow({
  title,
  description,
  control,
  status,
  onReset,
  resetLabel,
  inline = false,
  children,
  className,
  ...rowProps
}: Omit<ComponentPropsWithoutRef<"div">, "title"> & {
  title: ReactNode;
  description?: ReactNode;
  control?: ReactNode;
  status?: ReactNode;
  onReset?: () => void;
  resetLabel?: string;
  /** Small controls like switches and keycaps can stay beside the title on phones. */
  inline?: boolean;
}) {
  const titleId = useId();
  return (
    <div
      {...rowProps}
      role="group"
      aria-labelledby={titleId}
      data-slot="settings-row"
      className={cn(
        "group/settings-row @container/settings-row rounded-xl px-3 sm:px-4 aria-disabled:opacity-64 aria-disabled:[&_*]:text-muted-foreground",
        children ? "pt-3 pb-1" : "py-3",
        className,
      )}
    >
      <div
        className={cn(
          inline
            ? "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"
            : "flex flex-col gap-3 @min-[32rem]/settings-row:grid @min-[32rem]/settings-row:grid-cols-[minmax(0,1fr)_auto] @min-[32rem]/settings-row:items-center",
          "@min-[32rem]/settings-row:gap-8",
        )}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-h-5 items-center gap-1.5">
            <h3
              id={titleId}
              tabIndex={-1}
              className="min-w-0 text-sm font-medium text-foreground"
            >
              {title}
            </h3>
            {onReset && (
              <span className="inline-flex size-5 shrink-0 items-center justify-center">
                <SettingResetButton
                  inputId={titleId}
                  label={
                    resetLabel ??
                    (typeof title === "string"
                      ? "Reset " + title.toLowerCase()
                      : "Reset to default")
                  }
                  onReset={onReset}
                />
              </span>
            )}
          </div>
          {description ? (
            <p className="max-w-2xl text-pretty text-xs leading-normal text-muted-foreground">
              {description}
            </p>
          ) : null}
          {status ? (
            <div className="pt-0.5 text-xs text-muted-foreground">{status}</div>
          ) : null}
        </div>
        {control ? (
          <div className="flex w-full min-w-0 shrink-0 items-center gap-2 @min-[32rem]/settings-row:w-auto @min-[32rem]/settings-row:justify-end @min-[32rem]/settings-row:[&_[data-slot=select-trigger]]:min-w-40">
            {control}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function SettingResetButton({
  label,
  inputId,
  onReset,
}: {
  label: string;
  inputId?: string;
  onReset: () => void;
}) {
  return (
    <ActionButton
      size="icon-micro"
      variant="ghost-muted"
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onReset();
        // This button disappears on reset. Return focus to its updated setting.
        if (inputId)
          requestAnimationFrame(() => {
            document.getElementById(inputId)?.focus({ preventScroll: true });
          });
      }}
    >
      <Undo2Icon className="size-3" />
    </ActionButton>
  );
}
