/* Draft editing adapted from apps/web/src/hooks/useCommitOnBlur.ts
 * and components/ui/draft-input.tsx @ 0cf50e1. MIT, see LICENSE.shell. */
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/shell/components/ui/input-group";
import type { Preferences } from "./preferences";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { type Ledger } from "../lib/ledger";
import { type Forecast } from "../lib/forecast";
import { type Scenario } from "../lib/scenarios";
import { type LedgerPatch, type Decision } from "../lib/tools";
import { type View } from "../lib/layout-language";
import { decimal, units } from "../lib/money";
import { cn } from "@/shell/lib/utils";

export type Notice = string | { success: string };

type Work = {
  paired: boolean;
  streaming: boolean;
  draftPaused: boolean;
  confirmTerms: () => void;
  fx: ReturnType<typeof import("./automatic-rates").useAutomaticRates>;
  accountName: string;
  book: import("../lib/tools").Store;
  openHistory: (initial?: string) => void;
  openLibrary: (type: "templates" | "backup") => void;
  openAccounts: (view?: "accounts" | "reconcile" | "transfer") => void;
  chooseAccount: (id: string) => void;
  applyAccounts: (store: import("../lib/tools").Store) => boolean;
  preferences: Preferences;
  changePreferences: (patch: Partial<Preferences>) => void;
  begin: () => void;
  end: () => void;
  t: Decision;
  l: Ledger;
  p: Scenario;
  f: Forecast;
  baseline: Forecast;
  update: (delta: Partial<Decision>) => void;
  edit: (patch: Partial<Scenario>, view?: View) => boolean;
  setLedger: (patch: LedgerPatch) => boolean;
  manage: (initial: string) => void;
  show: (day: number) => void;
  notify: (message: Notice) => void;
  compare: () => void;
  editQuestion: (text: string) => void;
};
export const Context = createContext<Work | null>(null);
export function useWork() {
  return useContext(Context)!;
}

export function NumberField({
  id,
  className,
  disabled,
  label,
  value,
  onSet,
  prefix,
  scale = 2,
  max = 999999999n,
  optional = false,
}: {
  id?: string;
  className?: string;
  disabled?: boolean;
  label: string;
  value: bigint | null;
  onSet: (value: bigint | null) => void;
  prefix: string;
  scale?: number;
  max?: bigint;
  optional?: boolean;
}) {
  return (
    <Input
      id={id}
      className={className}
      disabled={disabled}
      inputMode={scale === 0 ? "numeric" : "decimal"}
      placeholder={optional ? "No cap" : "—"}
      label={label}
      prefix={prefix}
      text={value === null ? "" : units(value, scale === 0 ? "JPY" : "USD")}
      onText={(s) => {
        if (!s && optional) {
          onSet(null);
          return true;
        }
        const d = decimal(s);
        const factor = 10n ** BigInt(scale);
        if (!d || d.d > factor || (d.n * factor) / d.d > max) return false;
        onSet((d.n * factor) / d.d);
        return true;
      }}
    />
  );
}
export function Input({
  id,
  className,
  disabled,
  placeholder = "—",
  inputMode = "decimal",
  label,
  text,
  onText,
  prefix,
}: {
  id?: string;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  inputMode?: "numeric" | "decimal";
  label: string;
  text: string;
  onText: (v: string) => boolean;
  prefix: ReactNode;
}) {
  // Keep drafts as strings. Only the money parser commits to the ledger.
  const [draft, setDraft] = useState<string | null>(null);
  const valueOnFocus = useRef(text);
  const { notify } = useWork();
  return (
    <InputGroup
      className={cn(
        "w-28 shrink-0 tabular-nums **:data-[slot=input]:text-right",
        className,
      )}
    >
      <InputGroupAddon className="text-xs text-muted-foreground">
        {prefix}
      </InputGroupAddon>
      <InputGroupInput
        id={id}
        disabled={disabled}
        size="compact"
        aria-label={label}
        inputMode={inputMode}
        value={draft ?? text}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          valueOnFocus.current = text;
          e.currentTarget.select();
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape" && draft !== null) {
            e.preventDefault();
            e.stopPropagation();
            setDraft(null);
          }
        }}
        onBlur={() => {
          const next = draft?.trim();
          setDraft(null);
          if (
            next !== undefined &&
            next !== valueOnFocus.current &&
            next !== text &&
            !onText(next)
          )
            notify(
              "Check the amount and decimal places for " +
                label.toLowerCase() +
                ".",
            );
        }}
      />
    </InputGroup>
  );
}
