import type { ReactNode } from 'react';

export interface TapeViewportRow {
  id: string;
  height: number;
  heading?: boolean;
  label: () => ReactNode;
  cells: () => ReactNode;
}

export interface TapeChartViewportProps {
  label: string;
  height: string;
  roomWidth: number;
  timelineWidth: number;
  corner: ReactNode;
  header: ReactNode;
  rows: readonly TapeViewportRow[];
  onScroll: () => void;
}
