"use client";

import { useId, useState, type FormEvent } from "react";
import { minorDigits, parseAmount } from "@/lib/currencies";
import type { Store } from "@/lib/tools";
import {
  createWorkspace,
  renameWorkspace,
  workspaceName,
  workspaceNameError,
} from "@/lib/workspaces";
import { Button } from "@/shell/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@/shell/components/ui/dialog";
import { Input } from "@/shell/components/ui/input";
import { Label } from "@/shell/components/ui/label";
import { useWork } from "./context";
import { CurrencyPicker } from "./currency-picker";

const amounts = [
  ["opening", "Opening balance"],
  ["reserve", "Reserve"],
] as const;
type Field = "name" | (typeof amounts)[number][0];

export function WorkspaceDialog({
  book,
  mode,
  onClose,
  onSave,
}: {
  book: Store;
  mode: "create" | "rename";
  onClose: () => void;
  onSave: (next: Store) => void;
}) {
  const { preferences } = useWork();
  const [currency, setCurrency] = useState(
    book.current === "Personal"
      ? book.Personal.ledger.accountCurrency
      : preferences.currency,
  );
  const [error, setError] = useState<{ field: Field; message: string }>();
  const id = useId();
  const rename = mode === "rename";
  const title = rename ? "Rename workspace" : "Create workspace";
  const digits = minorDigits(currency);

  function field(key: Field) {
    const invalid = error?.field === key;
    return {
      id: id + key,
      name: key,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? id + "error" : undefined,
      onChange: () => {
        if (invalid) setError(undefined);
      },
    };
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (key: Field) => String(data.get(key) ?? "").trim();
    function invalid(field: Field, message: string) {
      setError({ field, message });
      const input = form.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.focus();
    }
    const name = read("name");
    const problem = workspaceNameError(book, name, rename);
    if (problem) return invalid("name", problem);

    const opening = parseAmount(read("opening") || "0", currency);
    const reserve = parseAmount(read("reserve") || "0", currency);
    if (opening === null || reserve === null) {
      const key = opening === null ? "opening" : "reserve";
      return invalid(
        key,
        digits
          ? "Enter an amount in " +
              currency +
              " with up to " +
              digits +
              " decimal places."
          : "Enter a whole amount in " + currency + ".",
      );
    }
    if (reserve < 0n)
      return invalid("reserve", "Reserve must be zero or more.");
    const next = rename
      ? renameWorkspace(book, name)
      : createWorkspace(book, { name, currency, opening, reserve });
    if (!next)
      return invalid(
        "name",
        "Couldn’t save this workspace. Check the name and try again.",
      );
    onSave(next);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        className="max-w-md overflow-hidden max-sm:pb-safe"
        closeButtonSize="icon-xl"
      >
        <DialogHeader className="shrink-0 gap-1 px-5 pt-5 pb-4 max-sm:pt-4">
          <DialogTitle className="pe-10">{title}</DialogTitle>
          <DialogDescription className="[@media(max-height:480px)]:sr-only">
            {rename
              ? "Your accounts and decisions stay the same."
              : "Start with a blank ledger. Add entries or import a CSV later."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={submit}
          noValidate
          autoComplete="off"
        >
          <div className="min-h-0 space-y-4 overflow-y-auto px-5 pt-1 pb-5 [@media(max-height:480px)]:space-y-3 [@media(max-height:480px)]:pb-3 max-sm:[&_input]:min-h-10">
            <div className="flex items-end gap-3">
              <div className="grid min-w-0 flex-1 gap-2">
                <Label className="text-sm" htmlFor={id + "name"}>
                  Workspace name
                </Label>
                <Input
                  {...field("name")}
                  required
                  maxLength={42}
                  defaultValue={rename ? workspaceName(book) : ""}
                  onFocus={(event) => {
                    if (rename) event.currentTarget.select();
                  }}
                  placeholder="My business"
                  size="lg"
                />
              </div>
              {!rename && (
                <div className="grid w-24 shrink-0 gap-2 sm:w-28 [&_button]:min-h-9 max-sm:[&_button]:min-h-10.5">
                  <span className="text-sm font-medium">Currency</span>
                  <CurrencyPicker
                    value={currency}
                    onChange={(value) => {
                      setCurrency(value);
                      if (error?.field !== "name") setError(undefined);
                    }}
                  />
                </div>
              )}
            </div>
            {!rename && (
              <div>
                <div className="grid grid-cols-2 gap-3">
                  {amounts.map(([key, label]) => (
                    <div className="grid min-w-0 gap-2" key={key}>
                      <Label className="text-sm" htmlFor={id + key}>
                        {label}
                      </Label>
                      <Input
                        {...field(key)}
                        inputMode={digits ? "decimal" : "numeric"}
                        placeholder="0"
                        size="lg"
                      />
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground [@media(max-height:480px)]:sr-only">
                  Both amounts are optional. Reserve is how much you want to
                  keep available.
                </p>
              </div>
            )}
          </div>
          {error && (
            <p
              role="alert"
              id={id + "error"}
              className="px-5 pb-3 text-sm text-destructive-foreground [@media(max-height:480px)]:text-xs"
            >
              {error.message}
            </p>
          )}
          <DialogFooter className="shrink-0 flex-row justify-end px-5 py-3">
            <DialogClose
              render={
                <Button
                  variant="outline"
                  className="max-sm:h-11 max-sm:flex-1"
                />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" className="max-sm:h-11 max-sm:grow">
              {title}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
