export interface CurvePoint {
  x: number;
  y: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * A smooth path through the points that never overshoots them (monotone cubic in x), so a curve between a 20% and a
 * 25% bucket cannot dip below 20% or rise above 25%. Points must be sorted by x.
 */
export function smoothPath(points: CurvePoint[]): string {
  const [first] = points;
  if (!first) return '';
  if (points.length === 1) return `M${round(first.x)},${round(first.y)}`;
  const slopes = points.slice(1).map((point, index) => {
    const from = points[index]!;
    return point.x === from.x ? 0 : (point.y - from.y) / (point.x - from.x);
  });
  const tangents = points.map((_, index) => {
    if (index === 0) return slopes[0]!;
    if (index === points.length - 1) return slopes[index - 1]!;
    const before = slopes[index - 1]!;
    const after = slopes[index]!;
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  // Keep each tangent within three times the neighbouring slopes, which is what stops the overshoot.
  slopes.forEach((slope, index) => {
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      return;
    }
    const a = tangents[index]! / slope;
    const b = tangents[index + 1]! / slope;
    const size = Math.hypot(a, b);
    if (size > 3) {
      tangents[index] = (3 * a * slope) / size;
      tangents[index + 1] = (3 * b * slope) / size;
    }
  });
  const segments = points.slice(1).map((point, index) => {
    const from = points[index]!;
    const reach = (point.x - from.x) / 3;
    return `C${round(from.x + reach)},${round(from.y + tangents[index]! * reach)} ${round(point.x - reach)},${round(
      point.y - tangents[index + 1]! * reach,
    )} ${round(point.x)},${round(point.y)}`;
  });
  return `M${round(first.x)},${round(first.y)}${segments.join('')}`;
}

/** The same curve closed down to the baseline, for the filled area under it. */
export function areaPath(points: CurvePoint[], baseline: number): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return '';
  return `${smoothPath(points)}L${round(last.x)},${round(baseline)}L${round(first.x)},${round(baseline)}Z`;
}
