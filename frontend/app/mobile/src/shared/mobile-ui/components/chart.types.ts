import type { ColorTokens } from '../primitives';

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  /** Theme token such as `$primary`; SVG paint resolves it from the active theme. */
  color: ColorTokens;
  /** Optional custom text to display directly on the slice */
  sliceLabel?: string;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  /** Centre figure; callers may count items outside the slices (for example inactive rooms). */
  total: number;
  totalLabel: string;
  /** Optional formatted centre value, for example compact money instead of a raw number. */
  totalDisplay?: string;
  /** Hide centre copy when the surrounding card already explains the chart. */
  showTotal?: boolean;
  /** Callers with a richer detail list can hide the built-in legend. */
  showLegend?: boolean;
  /** Display percentage labels directly on the slice arcs. */
  showSlicePercentage?: boolean;
  /** Custom stroke width for a thicker or thinner donut ring. */
  strokeWidth?: number;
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
