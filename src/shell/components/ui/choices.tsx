"use client";

import type { ReactElement, ReactNode } from "react";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
} from "./menu";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectItem,
} from "./select";

type ChoiceProps<T extends string | number> = {
  value: T;
  items: { value: T; label: string }[];
  onChange: (value: T) => void;
};

export function ChoiceMenu<T extends string>({
  trigger,
  items,
  value,
  onChange,
  children,
  side,
}: ChoiceProps<T> & {
  trigger: ReactElement;
  children?: ReactNode;
  side?: "top" | "bottom";
}) {
  return (
    <Menu>
      <MenuTrigger render={trigger} />
      <MenuPopup align="start" side={side} className="min-w-48">
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {items.map((item) => (
            <MenuRadioItem key={item.value} value={item.value} closeOnClick>
              <span className="flex items-center justify-between gap-3">
                <span className="max-w-64 truncate">{item.label}</span>
                <MenuRadioItemIndicator />
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        {children && (
          <>
            <MenuSeparator />
            {children}
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

export function ChoiceSelect<T extends string | number>({
  label,
  items,
  value,
  onChange,
  disabled,
  compact,
}: ChoiceProps<T> & {
  label: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <Select<T>
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        aria-label={label}
        size={compact ? "compact" : "sm"}
        className={compact ? "min-w-0 w-auto tabular-nums" : undefined}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
