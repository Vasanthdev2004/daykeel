/* Adapted from tremorlabs/tremor src/components/ProgressBar/ProgressBar.tsx
 * v0.0.3 @ ca4d588. Apache-2.0, see LICENSE.summaries.
 * Use exact minor units, normalized ARIA values and the workspace palette. */
export function FundingBar({
  funded,
  required,
  label,
}: {
  funded: bigint;
  required: bigint;
  label: string;
}) {
  const target = required > 0n ? required : 0n;
  const covered = funded >= target;
  // Truncate the display percentage so a one-cent shortfall never reads 100%.
  const value = covered
    ? 100
    : funded <= 0n
      ? 0
      : Number((funded * 10_000n) / target) / 100;
  return (
    <span
      data-slot="funding-bar"
      className="relative flex h-2 w-full items-center overflow-hidden rounded-full bg-foreground/10"
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span
        className={
          "h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-150 motion-safe:ease-out " +
          (covered ? "bg-(--mint)" : "bg-info")
        }
        style={{ width: value + "%" }}
      />
    </span>
  );
}
