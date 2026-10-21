export interface MetricPoint {
  key: string;
  label: string;
  /** Optional short tick label; full labels remain in point titles. */
  axisLabel?: string;
  value: number | null;
}

/** Preserve signed values and missing gaps; a flat zero series still has a usable axis. */
export function metricPlot(points: readonly MetricPoint[], width = 560, height = 180) {
  const values = points
    .map((point) => point.value)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const y = (value: number) => height - ((value - min) / span) * height;
  let path = '';
  let connected = false;
  const positions = points.map((point, index) => {
    const x = points.length > 1 ? (index / (points.length - 1)) * width : width / 2;
    if (point.value === null || !Number.isFinite(point.value)) {
      connected = false;
      return null;
    }
    const at = { x, y: y(point.value), point };
    path += `${connected ? ' L' : ' M'}${at.x},${at.y}`;
    connected = true;
    return at;
  });
  return {
    min,
    max: max === min ? min + 1 : max,
    zero: y(0),
    positions,
    path,
    ticks: [0, 1, 2, 3, 4].map((i) => ({ value: min + (span * i) / 4, y: height - (height * i) / 4 })),
  };
}
