/* Currency search adapted from apps/web/src/components/chat/
 * {ModelPickerContent,ModelListRow}.tsx @ 0cf50e1, using the local
 * ProviderModelPicker port. MIT, see LICENSE.shell. */
"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, Search } from "lucide-react";
import { useRef, useState } from "react";
import { currencyCodes } from "@/lib/currencies";
import { Input } from "@/shell/components/ui/input";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@/shell/components/ui/popover";
import { ScrollArea } from "@/shell/components/ui/scroll-area";
import { SelectButton } from "@/shell/components/ui/select";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";

const names = new Intl.DisplayNames(["en"], { type: "currency" });
const currencies = currencyCodes.map((code) => ({
  code,
  name: names.of(code) ?? code,
}));

export function CurrencyPicker({
  value,
  onChange,
  label = "Currency",
}: {
  value: string;
  onChange: (code: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const touch = useMediaQuery({ pointer: "coarse" });
  const term = query.trim().toLowerCase();
  const matches = currencies.filter(({ code, name }) =>
    (code + " " + name).toLowerCase().includes(term),
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setQuery("");
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={<SelectButton className="min-w-0" aria-label={label} />}
      >
        {value || "Choose currency"}
      </PopoverTrigger>
      <PopoverPopup
        ref={popup}
        initialFocus={touch ? popup : search}
        aria-label="Choose currency"
        padding="none"
        className="before:hidden"
        touchBackdrop
      >
        <div className="relative flex max-h-(--available-height) w-[min(19rem,calc(100vw-1.5rem))] flex-col overflow-hidden bg-muted/40">
          <Combobox.Root<string>
            inline
            open
            autoHighlight
            items={currencies.map((c) => c.code)}
            filteredItems={matches.map((c) => c.code)}
            filter={null}
            value={value || null}
            onValueChange={(key, details) => {
              if (!key || details.reason !== "item-press") return;
              onChange(key);
              setOpen(false);
            }}
          >
            <label className="block min-w-0 shrink-0 cursor-text px-3 pt-2.5">
              <div className="relative -translate-y-px border-b border-border/70 pb-1.5 transition-colors focus-within:border-ring">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1.5 left-0 size-4 shrink-0 text-muted-foreground/55"
                />
                <Combobox.Input
                  ref={search}
                  aria-label="Search currencies"
                  placeholder="Search by code or name…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.nativeEvent.isComposing || e.keyCode === 229) {
                      e.preventBaseUIHandler();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setOpen(false);
                    }
                  }}
                  className="flex w-full [&_input]:h-6.5 [&_input]:ps-5 [&_input]:font-sans [&_input]:leading-6.5"
                  render={
                    <Input
                      unstyled
                      size="sm"
                      className="rounded-none bg-transparent text-sm"
                    />
                  }
                />
              </div>
            </label>
            <ScrollArea
              observeContent
              scrollbarGutter
              scrollFade
              focusRing={false}
              className="h-auto max-h-60"
            >
              <Combobox.List
                aria-label="Currencies"
                className="not-empty:scroll-py-1 not-empty:p-1"
              >
                {matches.map(({ code, name }) => (
                  <Combobox.Item
                    key={code}
                    value={code}
                    aria-label={code}
                    aria-description={name}
                    data-slot="combobox-item"
                    className="group relative flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left outline-none hover:bg-foreground/[0.09] data-highlighted:bg-foreground/[0.09] data-highlighted:text-accent-foreground sm:min-h-7 forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]!"
                  >
                    <span className="w-9 shrink-0 text-sm font-medium">
                      {code}
                    </span>
                    <span
                      title={name}
                      className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
                    >
                      {name}
                    </span>
                    {value === code && (
                      <Check className="size-3.5 shrink-0" aria-hidden />
                    )}
                  </Combobox.Item>
                ))}
              </Combobox.List>
            </ScrollArea>
            {!matches.length && (
              <p
                role="status"
                className="px-3 py-4 text-center text-sm text-muted-foreground"
              >
                No currencies found
              </p>
            )}
          </Combobox.Root>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
