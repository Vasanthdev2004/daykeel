/* Adapted from Thesys packages/libraries/dashboard/src/components/shared/
 * {Legend,TextureTile} @ ddaec48. MIT, see LICENSE.visuals. */
import type { Datum } from "@/lib/dashboard-data";
import { formatAmount } from "@/lib/currencies";

export type Series = { rows: Datum[]; onDay?: (day: number) => void };
export function amount(row: Datum, value = row.value) {
  return formatAmount(value, row.currency);
}

// Only geometry uses floating point. Subtract in minor units before scaling,
// so even a small difference between large balances retains its position.
export function ratio(n: bigint, d: bigint) {
  return d ? Number((n * 10000000n) / d) / 10000000 : 0;
}
export function extent(values: bigint[]) {
  const low = values.reduce((a, v) => (v < a ? v : a), 0n);
  const high = values.reduce((a, v) => (v > a ? v : a), 0n);
  const x = (v: bigint) => (high === low ? 0.5 : ratio(v - low, high - low));
  return { low, high, x };
}

export function ScenarioKey({ bars = false }: { bars?: boolean }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className={
            bars
              ? "w-3 border-t border-dashed border-current"
              : "size-2 rounded-full border border-foreground"
          }
        />
        Original
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden
          className={
            bars
              ? "h-1.5 w-3 rounded-sm bg-info"
              : "size-2 rounded-full bg-foreground"
          }
        />
        Scenario
      </span>
    </div>
  );
}

export function TextureTile({
  id,
  index,
  ink,
}: {
  id: string;
  index: number;
  ink: string;
}) {
  const turn = [45, 45, -45, 90, 45, 0][index % 6];
  const dots = index % 6 === 0;
  const cross = index % 6 === 4;
  const size = dots ? 6 : cross ? 5 : 4.5;
  return (
    <pattern
      id={id}
      width={size}
      height={size}
      patternUnits="userSpaceOnUse"
      patternTransform={turn ? "rotate(" + turn + ")" : undefined}
    >
      {dots ? (
        <circle cx="1.8" cy="1.8" r=".9" fill={ink} />
      ) : (
        <line x1="0" y1="0" x2="0" y2={size} stroke={ink} strokeWidth="1.2" />
      )}
      {cross && (
        <line x1="0" y1="0" x2={size} y2="0" stroke={ink} strokeWidth="1.2" />
      )}
    </pattern>
  );
}
