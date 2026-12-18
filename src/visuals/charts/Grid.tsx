/* Adapted from Thesys, packages/react-ui/src/components/Charts/shared/cartesian/Grid.tsx
   @ ddaec48. MIT, see LICENSE.visuals. */
import type { ScaleLinear } from "d3-scale";
import React from "react";

interface GridProps {
  yScale: ScaleLinear<number, number>;
  chartWidth: number;
  tickCount: number;
}

export const Grid: React.FC<GridProps> = ({
  yScale,
  chartWidth,
  tickCount,
}) => {
  const ticks = yScale.ticks(tickCount);
  // Emphasize the zero baseline only when the domain actually spans negatives —
  // for all-positive charts tick 0 sits at the chart bottom and must stay a
  // regular (dashed) gridline, pixel-identical to before negative support.
  const spansNegative = (yScale.domain()[0] ?? 0) < 0;

  return (
    <g
      className="decision-area-chart-grid"
      stroke="var(--border)"
      strokeDasharray="3 3"
    >
      {ticks.map((tick) => (
        <line
          key={tick}
          vectorEffect="non-scaling-stroke"
          strokeDasharray={spansNegative && tick === 0 ? "none" : undefined}
          x1={0}
          x2={chartWidth}
          y1={yScale(tick)}
          y2={yScale(tick)}
        />
      ))}
    </g>
  );
};
