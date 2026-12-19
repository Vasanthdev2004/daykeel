// The app's two answer charts, redrawn in SVG from the Studio sample (fictional March 2027 data):
// opening $2,500, client invoice +$3,300 on Mar 5, camera -$1,200 on Mar 8, rent -$1,600 on Mar 12,
// reserve $800, closing $3,000. Spending: Rent $1,600 (57.1%), Purchases $1,200 (42.9%).
import { Bars, Chevron, UpRight } from "./glyphs";

// a half-ring gauge, as the app draws its donut: rent from the left, purchases to the right
function arc(cx: number, cy: number, r: number, a0: number, a1: number) {
  const p = (a: number) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export function DonutCard() {
  const rent = 0.571;
  const gap = 0.035;
  const a0 = Math.PI;
  const aRent = Math.PI * (1 - rent) + gap / 2;
  const aBuy = Math.PI * (1 - rent) - gap / 2;
  return (
    <div className="dk-card dk-chart">
      <div className="dk-card__head">
        <b>Spending by category</b>
        <span className="dk-sel">
          <Bars /> Donut <Chevron />
        </span>
      </div>
      <div className="dk-donut">
        <svg viewBox="0 0 160 86" aria-hidden="true">
          <defs>
            <pattern id="dk-dots" width="4" height="4" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.7" fill="#2f6cf6" opacity="0.55" />
            </pattern>
            <pattern id="dk-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <path d="M0 0V4" stroke="#e7b56f" strokeWidth="1" opacity="0.45" />
            </pattern>
          </defs>
          <path d={arc(80, 80, 62, a0, aRent)} stroke="url(#dk-dots)" strokeWidth="20" fill="none" />
          <path d={arc(80, 80, 62, aBuy, 0)} stroke="url(#dk-hatch)" strokeWidth="20" fill="none" />
          <path d={arc(80, 80, 73, a0, aRent)} stroke="#2f6cf6" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d={arc(80, 80, 73, aBuy, 0)} stroke="#e7b56f" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </svg>
        <div className="dk-donut__total">
          <b>$2,800</b>
          <span>Total</span>
        </div>
      </div>
      <div className="dk-legend">
        <span className="dk-legend__row" style={{ ["--c" as string]: "#2f6cf6" }}>
          Rent<i>57.1%</i>
          <b>$1,600</b>
        </span>
        <span className="dk-legend__row" style={{ ["--c" as string]: "#e7b56f" }}>
          Purchases<i>42.9%</i>
          <b>$1,200</b>
        </span>
      </div>
    </div>
  );
}

// x for a day of March 2027 across w; y for an amount between lo and hi across h
const X = (d: number, w: number) => ((d - 1) / 30) * w;
const Y = (v: number, lo: number, hi: number, h: number) => h - ((v - lo) / (hi - lo)) * h;

function stepPath(points: [number, number][], w: number, h: number, lo: number, hi: number) {
  let d = `M0 ${Y(points[0][1], lo, hi, h).toFixed(1)}`;
  for (const [day, v] of points.slice(1)) d += ` H${X(day, w).toFixed(1)} V${Y(v, lo, hi, h).toFixed(1)}`;
  return d + ` H${w}`;
}

export function BalanceCard() {
  const w = 300;
  const h = 96;
  const pts: [number, number][] = [
    [1, 2500],
    [5, 5800],
    [8, 4600],
    [12, 3000],
  ];
  const line = stepPath(pts, w, h, 0, 5800);
  const reserve = Y(800, 0, 5800, h);
  return (
    <div className="dk-card dk-chart">
      <div className="dk-card__head">
        <b>Balance over time</b>
        <span className="dk-sel">
          <Bars /> Area <Chevron />
        </span>
      </div>
      <div className="dk-big">
        <b>$3,000</b>
        <span>
          Mar 31 <UpRight />
        </span>
      </div>
      <div className="dk-area">
        <span className="dk-area__y dk-area__y--top">$5,800</span>
        <span className="dk-area__y dk-area__y--low">$0</span>
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="dk-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2f6cf6" stopOpacity="0.32" />
              <stop offset="1" stopColor="#2f6cf6" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={`${line} V${h} H0 Z`} fill="url(#dk-fill)" />
          <path d={`M0 ${reserve.toFixed(1)} H${w}`} stroke="#22c55e" strokeWidth="1.2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <path d={line} stroke="#2f6cf6" strokeWidth="1.6" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="dk-axis">
        <span>Mar 1</span>
        <span>Mar 31</span>
      </div>
      <div className="dk-foot">
        <span>End of day</span>
        <span className="dk-reserve">Reserve $800</span>
      </div>
    </div>
  );
}

// the Late payment plan with the invoice dragged to Mar 19: rent on Mar 12 leaves -$300; an advance of
// EUR 1,000 ($1,100) by Mar 11 lifts that day to $800, and EUR 2,000 ($2,200) lands on Mar 19
export function shortfallPaths(w: number, h: number) {
  const lo = -800;
  const hi = 3400;
  const late: [number, number][] = [
    [1, 2500],
    [8, 1300],
    [12, -300],
    [19, 3000],
  ];
  const fixed: [number, number][] = [
    [1, 2500],
    [8, 1300],
    [11, 2400],
    [12, 800],
    [19, 3000],
  ];
  return {
    late: stepPath(late, w, h, lo, hi),
    fixed: stepPath(fixed, w, h, lo, hi),
    reserve: Y(800, lo, hi, h),
    zero: Y(0, lo, hi, h),
    lowLate: Y(-300, lo, hi, h),
    lowFixed: Y(800, lo, hi, h),
    x12: X(12, w),
  };
}
