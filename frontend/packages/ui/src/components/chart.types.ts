import type { ColorTokens } from 'tamagui';

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  /** Theme token such as `$primary`; SVG paint resolves it from the active theme. */
  color: ColorTokens;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  /** Centre figure; callers may count items outside the slices (for example inactive rooms). */
  total: number;
  totalLabel: string;
  /** Legend text when there are no slices. */
  emptyLabel?: string;
  /** Diameter in pixels. */
  size?: number;
}

export interface TrendSeries {
  key: string;
  label: string;
  color: ColorTokens;
}

export interface TrendPoint {
  key: string;
  /** Axis label under the bar, such as a short date. */
  label: string;
  /** Value per series key; a missing key counts as zero. */
  values: Readonly<Record<string, number>>;
}

export interface TrendChartProps {
  /** Accessible name of the plot. */
  label: string;
  /** Stacked from the bottom up in this order. */
  series: readonly TrendSeries[];
  points: readonly TrendPoint[];
  emptyTitle?: string;
  emptyMessage: string;
  /** Plot height in pixels. */
  height?: number;
  /**
   * Text of an axis tick and of a bar value, such as a compact amount; plain numbers otherwise. A formatted axis is
   * widened to fit it.
   */
  formatValue?: (value: number) => string;
}
