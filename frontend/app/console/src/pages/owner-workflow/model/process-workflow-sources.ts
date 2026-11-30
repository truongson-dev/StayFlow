import type { ProcessActivity, ProcessMap, ProcessReport, ProcessWorkforce } from '@repo/entities/process-map';
import type { WorkflowLiveSource } from './process-workspace-live';

/** What the page holds of one read: the last good data stays when a later read failed. */
interface Read<T> {
  data?: T;
  dataUpdatedAt: number;
}

const withStandards = new WeakMap<ProcessReport, { standards: ProcessReport['standards']; report: ProcessReport }>();

/**
 * Today's standards come from a one-day read, while the rest of the report comes from the week around it. A day read
 * that delivered no standards (it has not answered, or its source has none) leaves the week's own standards alone.
 * The merged report is remembered per pair, so the view built from it is not rebuilt every tick.
 */
function reportWithStandards(week: ProcessReport, day: ProcessReport | undefined) {
  const standards = day?.available ? day.standards : [];
  if (!standards.length) return week;
  const cached = withStandards.get(week);
  if (cached?.standards === standards) return cached.report;
  const report = { ...week, standards };
  withStandards.set(week, { standards, report });
  return report;
}

/** The live sources of the processes whose map has been read, from the reads of each one, aligned by process. */
export function workflowSources(reads: {
  maps: readonly Read<ProcessMap>[];
  activities: readonly Read<ProcessActivity>[];
  reports: readonly Read<ProcessReport>[];
  /** The one-day reads that carry today's standards; absent when the chosen span is not today. */
  dayStandards?: readonly Read<ProcessReport>[];
  workforce: readonly Read<ProcessWorkforce>[];
}): WorkflowLiveSource[] {
  return reads.maps.flatMap(({ data: map }, index) => {
    if (!map) return [];
    const week = reads.reports[index]?.data;
    const report = week && reportWithStandards(week, reads.dayStandards?.[index]?.data);
    return [
      {
        map,
        activity: reads.activities[index]?.data,
        report: report?.processVersion === map.processVersion ? report : undefined,
        workforce: reads.workforce[index]?.data,
        activityReceivedAt: reads.activities[index]?.dataUpdatedAt,
        reportReceivedAt: reads.reports[index]?.dataUpdatedAt,
      },
    ];
  });
}
