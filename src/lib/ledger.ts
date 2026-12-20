import type { Transaction } from "./transactions";
import type { Rates } from "./money";
export const spaces = {
  Personal: {
    opening: 0n,
    income: 0n,
    rent: 0n,
    price: 0n,
    item: "Purchase",
    payer: "Payment",
  },
  Studio: {
    opening: 250000n,
    income: 300000n,
    rent: 160000n,
    price: 180000n,
    item: "Camera",
    payer: "Client invoice",
  },
  Household: {
    opening: 210000n,
    income: 180000n,
    rent: 120000n,
    price: 90000n,
    item: "Laptop",
    payer: "Freelance pay",
  },
};
export type Space = keyof typeof spaces;
export type Ledger = {
  space: Space;
  accountId?: string;
  accountName?: string;
  categoryRules?: { merchant: string; category: string }[];
  autoRates?: boolean;
  statements?: { date: string; closing: bigint; signature: string }[];
  accountCurrency: string;
  transactions: Transaction[];
  opening: bigint;
  revision: number;
  renewal: boolean;
  renewalRevision: number;
  rates: Rates;
  reserve: bigint;
};
export function sample(space: Space = "Studio"): Ledger {
  return {
    space,
    accountCurrency: "USD",
    transactions: [],
    opening: spaces[space].opening,
    revision: 0,
    renewal: false,
    renewalRevision: 0,
    rates: { eur: "1.10", jpy: "150" },
    reserve: space === "Personal" ? 0n : 80000n,
  };
}
export type Entry = {
  id:
    | "opening"
    | "invoice"
    | "purchase"
    | "rent"
    | "advance"
    | "renewal"
    | `basket:${number}`
    | `tx:${string}`;
  transaction?: Transaction;
  source: string;
  label: string;
  day: number;
  amount: bigint;
  currency: string;
  protected: boolean;
  status: "settled" | "planned" | "conditional";
  account: Space;
};
