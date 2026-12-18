/* Adapted from Thesys, packages/react-ui/src/components/Charts/AreaChart/parts/{AreaSeries,GradientDefs}.tsx
   @ ddaec48. MIT, see LICENSE.visuals. */
import { curveStepAfter } from "d3-shape";
import type { ScaleLinear } from "d3-scale";
import {
  AREA_STRIDE,
  LINE_STRIDE,
  buildAreaD,
  buildAreaEdgeD,
  buildLineD,
} from "./seriesGeometry";

export type ChartPoint = { day: number; value: number };
type SeriesProps = {
  data: readonly ChartPoint[];
  xScale: ScaleLinear<number, number>;
  yScale: ScaleLinear<number, number>;
  color: string;
};

// Transactions change the balance on the posting date, never halfway
// between postings. Repeated dates preserve the intra-day debit order.
const curve = curveStepAfter;
export function AreaSeries({
  data,
  xScale,
  yScale,
  color,
  chartId,
  threshold,
  chartWidth,
  chartHeight,
}: SeriesProps & {
  chartId: string;
  threshold: number;
  chartWidth: number;
  chartHeight: number;
}) {
  const values = new Float64Array(data.length * AREA_STRIDE);

  data.forEach((row, i) => {
    const value = row.value;
    const y = yScale(value);

    values[i * AREA_STRIDE] = xScale(row.day);
    values[i * AREA_STRIDE + 1] = yScale(0);
    values[i * AREA_STRIDE + 2] = y;
    values[i * AREA_STRIDE + 3] = y;
  });
  const areaPath = buildAreaD(values, curve);
  const linePath = buildAreaEdgeD(values, curve);
  const edge = yScale(threshold);
  const gradientId = "grad-" + chartId;
  const clipId = "below-" + chartId;
  return (
    <g className="decision-area-chart-areas">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor={color} stopOpacity={0.26} />
          <stop offset="95%" stopColor={color} stopOpacity={0.025} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect
            x={-2}
            y={edge + 1}
            width={chartWidth + 4}
            height={Math.max(0, chartHeight - edge + 2)}
          />
        </clipPath>
      </defs>
      <path
        className="decision-area-chart-area-path"
        d={areaPath}
        fill={`url(#${gradientId})`}
      />
      <g fill="none" strokeWidth="2" strokeLinejoin="round">
        <path
          className="decision-area-chart-area-line"
          vectorEffect="non-scaling-stroke"
          d={linePath}
          stroke={color}
        />
        <path
          vectorEffect="non-scaling-stroke"
          clipPath={`url(#${clipId})`}
          d={linePath}
          stroke="var(--red)"
        />
      </g>
    </g>
  );
}

export function LineSeries({ data, xScale, yScale, color }: SeriesProps) {
  const values = new Float64Array(data.length * LINE_STRIDE);
  data.forEach((row, i) => {
    values[i * LINE_STRIDE] = xScale(row.day);
    values[i * LINE_STRIDE + 1] = yScale(row.value);
  });
  return (
    <path
      className="decision-line-chart-line"
      d={buildLineD(values, curve)}
      fill="none"
      vectorEffect="non-scaling-stroke"
      stroke={color}
      strokeWidth={1.5}
      strokeDasharray="5 4"
    />
  );
}
