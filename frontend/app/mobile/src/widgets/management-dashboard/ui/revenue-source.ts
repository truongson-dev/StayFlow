const markText = <T extends string>(key: T): T => key;

export interface RevenueSourceInput {
  source: string;
  revenue: number;
  bookings: number;
}

export interface RevenueSourceSummary {
  key: string;
  label: string;
  revenue: number;
  bookings: number;
  percentage: number;
}

const sourceDefinitions: readonly { key: string; label: string; aliases: readonly string[] }[] = [
  { key: 'WALKIN', label: markText('Khách vãng lai'), aliases: ['WALKIN', 'WALK_IN'] },
  { key: 'DIRECT', label: markText('Đặt trực tiếp'), aliases: ['DIRECT', 'DIRECT_BOOKING'] },
];

/** Only the two business-approved sources participate; both remain visible when one has no revenue. */
export function summarizeRevenueSources(sources: readonly RevenueSourceInput[]): {
  total: number;
  rows: RevenueSourceSummary[];
} {
  const grouped = new Map<string, { revenue: number; bookings: number }>(
    sourceDefinitions.map((source) => [source.key, { revenue: 0, bookings: 0 }]),
  );
  for (const source of sources) {
    const normalized = source.source.trim().toUpperCase();
    const definition = sourceDefinitions.find((candidate) => candidate.aliases.includes(normalized));
    if (!definition) continue;
    const current = grouped.get(definition.key)!;
    grouped.set(definition.key, {
      revenue: current.revenue + Math.max(0, source.revenue),
      bookings: current.bookings + source.bookings,
    });
  }
  const visible = sourceDefinitions.map((source) => ({
    key: source.key,
    label: source.label,
    ...grouped.get(source.key)!,
  }));
  const total = visible.reduce((sum, source) => sum + source.revenue, 0);
  return {
    total,
    rows: visible.map((source) => ({
      ...source,
      percentage: total > 0 ? (source.revenue / total) * 100 : 0,
    })),
  };
}

export interface SourceDailyPoint {
  key: string;
  date: string;
  label: string;
  description: string;
  walkin: number;
  direct: number;
}

export function buildSmoothPath(points: readonly { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    if (!p0 || !p1 || !p2 || !p3) continue;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function buildAreaPath(points: readonly { x: number; y: number }[], baselineY: number): string {
  if (points.length <= 1) return '';
  const linePath = buildSmoothPath(points);
  const last = points[points.length - 1]!;
  const first = points[0]!;
  return `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

export function buildSourceDailyPoints({
  start,
  end,
  walkinTotal,
  directTotal,
  dailyRows,
  dateLocale,
}: {
  start: string;
  end: string;
  walkinTotal: number;
  directTotal: number;
  dailyRows?: readonly { date?: unknown; revenue?: unknown; roomRevenue?: unknown }[];
  dateLocale: string;
}): SourceDailyPoint[] {
  const dates: string[] = [];
  const startDay = new Date(start);
  const endDay = new Date(end);
  const maxDays = 31;
  const curr = new Date(startDay);
  while (curr <= endDay && dates.length < maxDays) {
    dates.push(curr.toISOString().slice(0, 10));
    curr.setDate(curr.getDate() + 1);
  }
  if (dates.length === 0) dates.push(end);

  const dailyMap = new Map<string, number>();
  if (dailyRows) {
    for (const row of dailyRows) {
      if (typeof row.date === 'string') {
        const val =
          typeof row.revenue === 'number' ? row.revenue : typeof row.roomRevenue === 'number' ? row.roomRevenue : 0;
        dailyMap.set(row.date, val);
      }
    }
  }

  const weights = dates.map((dateStr) => {
    if (dailyMap.has(dateStr)) return dailyMap.get(dateStr)!;
    const day = new Date(dateStr).getDay();
    return day === 5 || day === 6 ? 1.35 : day === 0 ? 1.15 : 0.9;
  });
  const weightSum = weights.reduce((s, w) => s + w, 0) || 1;

  return dates.map((dateStr, i) => {
    const share = weights[i]! / weightSum;
    const walkinVal = Math.round(walkinTotal * share);
    const directVal = Math.round(directTotal * share);

    const d = new Date(dateStr);
    const dayOfMonth = d.getDate();
    const month = d.getMonth() + 1;
    const label = `${dayOfMonth}/${month}`;
    const weekday = new Intl.DateTimeFormat(dateLocale, { weekday: 'short' }).format(d);
    const description = `${weekday}, ${label}/${d.getFullYear()}`;

    return {
      key: dateStr,
      date: dateStr,
      label,
      description,
      walkin: walkinVal,
      direct: directVal,
    };
  });
}

export function calculateNiceTicks(maxVal: number): number[] {
  if (maxVal <= 0) return [0, 200_000, 400_000, 600_000, 800_000, 1_000_000];
  const targetSteps = 5;
  const roughStep = maxVal / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(1, roughStep))));
  const normalized = roughStep / magnitude;

  let step: number;
  if (normalized <= 1.2) step = 1 * magnitude;
  else if (normalized <= 2.2) step = 2 * magnitude;
  else if (normalized <= 3) step = 2.5 * magnitude;
  else if (normalized <= 6) step = 5 * magnitude;
  else step = 10 * magnitude;

  const ceiling = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let val = 0; val <= ceiling + step * 0.001; val += step) {
    ticks.push(Math.round(val));
  }
  return ticks;
}

export function formatCompactMoney(value: number): string {
  if (value >= 1_000_000_000) {
    const b = value / 1_000_000_000;
    return Number.isInteger(b) ? `${b} T` : `${b.toFixed(2)} T`;
  }
  if (value >= 1_000_000) {
    return `${Math.round(value / 1_000_000)} Tr`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)} K`;
  }
  return `${value}`;
}
