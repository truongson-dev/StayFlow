import type { ProcessMap, ProcessReport } from '@repo/entities/process-map';
import { shortStepName } from './process-phase';
import type { ProcessMonitoringThreshold } from '@repo/entities/configuration';

export interface ProcessStandardRow {
  elementId: string;
  label: string;
  /** Whether DiFlow keeps a processing standard for the step; without one the standard cannot be set here. */
  hasStandard: boolean;
  /** True once the hotel pinned its own value; otherwise the standard follows the recent average. */
  manual: boolean;
  /** The value the step is judged by now; null while DiFlow has none. */
  seconds: number | null;
  /** Mean processing time and the cases it comes from over the span the report read; the mean is null when unmeasured. */
  meanSeconds: number | null;
  sampleCount: number;
  /** The hotel's own late-alert mark for the step; null while it has none and the task's preset deadline applies. */
  thresholdSeconds: number | null;
}

export interface ProcessStandardGroup {
  processId: string;
  processVersion: number;
  name: string;
  rows: ProcessStandardRow[];
}

/** Steps with a processing standard, a measurement or a late-alert mark, in the order the diagram names them. */
export function processStandardGroup(
  map: ProcessMap,
  report: ProcessReport | undefined,
  thresholds: readonly ProcessMonitoringThreshold[] = [],
): ProcessStandardGroup {
  const available = report?.available ? report : undefined;
  const standards = new Map(
    (available?.standards ?? [])
      .filter((item) => item.metricType === 'PROCESSING')
      .map((item) => [item.elementId, item]),
  );
  const measured = new Map(
    (available?.rows ?? []).filter((item) => item.metricType === 'PROCESSING').map((item) => [item.elementId, item]),
  );
  const marks = new Map(
    thresholds
      .filter(
        (item) =>
          item.processId === map.processId &&
          item.processVersion === map.processVersion &&
          item.metricType === 'PROCESSING',
      )
      .map((item) => [item.elementId, item.thresholdSeconds]),
  );
  const rows = map.nodes.flatMap((node) => {
    const standard = standards.get(node.id);
    const row = measured.get(node.id);
    const mark = marks.get(node.id);
    if (!standard && !row && mark == null) return [];
    return [
      {
        elementId: node.id,
        label: shortStepName(node.name) || node.id,
        hasStandard: Boolean(standard),
        manual: standard?.selectedKind === 'MANUAL',
        seconds: standard
          ? standard.selectedKind === 'MANUAL'
            ? standard.manualSeconds
            : standard.referenceSeconds
          : null,
        meanSeconds: row?.meanSeconds ?? null,
        sampleCount: row?.sampleCount ?? 0,
        thresholdSeconds: mark ?? null,
      },
    ];
  });
  return { processId: map.processId, processVersion: map.processVersion, name: map.name, rows };
}
