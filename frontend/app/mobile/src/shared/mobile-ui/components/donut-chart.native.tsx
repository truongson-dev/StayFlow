import { SvgAsset } from '@di/ui';
import { donutArcs } from '../lib/chart-scene';
import { useChartPaint } from './chart-palette';
import type { DonutChartProps } from './chart.types';
import { DonutChartFrame } from './donut-chart-frame';
import { useCountUp } from './use-count-up';
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
export function DonutChart({
  slices,
  total,
  totalLabel,
  totalDisplay,
  showTotal = true,
  showLegend = true,
  showSlicePercentage = false,
  strokeWidth,
  emptyLabel,
  size = 180,
}: DonutChartProps) {
  const paint = useChartPaint();
  const shown = useCountUp(total);
  const stroke = strokeWidth ?? 14;
  const radius = strokeWidth ? Math.max(10, 50 - stroke / 2 - 2) : 42;
  const circumference = 2 * Math.PI * radius;
  const arcs = donutArcs(slices, circumference);
  const colors = new Map(slices.map((slice) => [slice.key, paint(slice.color)]));
  const sliceMap = new Map(slices.map((slice) => [slice.key, slice]));
  const sum = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  const sliceLabels =
    showSlicePercentage && sum > 0
      ? arcs.flatMap((arc) => {
          const slice = sliceMap.get(arc.key);
          if (!slice || slice.value <= 0) return [];
          const ratio = slice.value / sum;
          if (ratio < 0.05) return [];
          const midDistance = arc.offset + arc.length / 2;
          const angle = (midDistance / circumference) * 2 * Math.PI - Math.PI / 2;
          const textX = (50 + radius * Math.cos(angle)).toFixed(1);
          const textY = (50 + radius * Math.sin(angle)).toFixed(1);
          const text =
            slice.sliceLabel ?? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(ratio * 100)}%`;
          return [{ key: arc.key, x: textX, y: textY, text }];
        })
      : [];

  const labelsXml = sliceLabels
    .map(
      (lbl) =>
        `<text x="${lbl.x}" y="${lbl.y}" text-anchor="middle" dominant-baseline="central" alignment-baseline="central" font-size="${stroke >= 22 ? '7.5' : '5.5'}" font-weight="700" fill="#ffffff">${escape(lbl.text)}</text>`,
    )
    .join('');

  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r="${radius}" fill="none" stroke="${paint('$desktopGrid')}" stroke-width="${stroke}"/>${arcs.map((arc) => `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="${colors.get(arc.key)}" stroke-width="${stroke}" stroke-dasharray="${arc.length} ${circumference - arc.length}" stroke-dashoffset="${-arc.offset}"/>`).join('')}</g>${labelsXml}${showTotal ? `<text x="50" y="50" text-anchor="middle" font-size="16" font-weight="700" fill="${paint('$color')}">${escape(totalDisplay ?? String(shown))}</text><text x="50" y="60" text-anchor="middle" font-size="6.5" fill="${paint('$muted')}">${escape(totalLabel)}</text>` : ''}</svg>`;
  return (
    <DonutChartFrame
      slices={slices}
      emptyLabel={emptyLabel}
      size={size}
      showLegend={showLegend}
      figure={
        <SvgAsset
          width={size}
          height={size}
          label={`${totalLabel}: ${total}`}
          asset={{ xml, uri: 'data:image/svg+xml,' + encodeURIComponent(xml), width: size, height: size }}
        />
      }
    />
  );
}
