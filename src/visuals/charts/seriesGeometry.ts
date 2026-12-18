/* Adapted from Thesys, packages/react-ui/src/components/Charts/shared/cartesian/seriesGeometry.ts
   @ ddaec48. MIT, see LICENSE.visuals. */
// Per point: [x, y] for lines and [x, y0, y1, yEdge] for area fills.
import { area as d3Area, line as d3Line, type CurveFactory } from "d3-shape";

export const LINE_STRIDE = 2;
export const AREA_STRIDE = 4;

/** Index array [0..n) — what the d3 generators iterate while accessors read
 *  the flat vector. Tiny (≤ point count) and short-lived. */
const indices = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Whether the scalar at `i` is a real value (not a missing-value NaN). */
const finiteAt = (values: ArrayLike<number>, i: number): boolean =>
  Number.isFinite(values[i]);

/** Line `d` from `[x, y]` scalars. Breaks the line where y is missing. */
export function buildLineD(
  values: ArrayLike<number>,
  curve: CurveFactory,
): string {
  const n = Math.floor(values.length / LINE_STRIDE);
  const gen = d3Line<number>()
    .defined((i) => finiteAt(values, i * LINE_STRIDE + 1))
    .x((i) => values[i * LINE_STRIDE] ?? 0)
    .y((i) => values[i * LINE_STRIDE + 1] ?? 0)
    .curve(curve);
  return gen(indices(n)) ?? "";
}

/** Area fill `d` from `[x, y0, y1, yEdge]` scalars; breaks where y1 is missing. */
export function buildAreaD(
  values: ArrayLike<number>,
  curve: CurveFactory,
): string {
  const n = Math.floor(values.length / AREA_STRIDE);
  const gen = d3Area<number>()
    .defined((i) => finiteAt(values, i * AREA_STRIDE + 2))
    .x((i) => values[i * AREA_STRIDE] ?? 0)
    .y0((i) => values[i * AREA_STRIDE + 1] ?? 0)
    .y1((i) => values[i * AREA_STRIDE + 2] ?? 0)
    .curve(curve);
  return gen(indices(n)) ?? "";
}

/** Area edge stroke `d`; breaks where yEdge is missing. */
export function buildAreaEdgeD(
  values: ArrayLike<number>,
  curve: CurveFactory,
): string {
  const n = Math.floor(values.length / AREA_STRIDE);
  const gen = d3Line<number>()
    .defined((i) => finiteAt(values, i * AREA_STRIDE + 3))
    .x((i) => values[i * AREA_STRIDE] ?? 0)
    .y((i) => values[i * AREA_STRIDE + 3] ?? 0)
    .curve(curve);
  return gen(indices(n)) ?? "";
}
