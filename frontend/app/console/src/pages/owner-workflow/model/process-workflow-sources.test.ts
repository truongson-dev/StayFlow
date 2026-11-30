import { describe, expect, it } from 'vitest';
import {
  processMapSchema,
  processReportSchema,
  type ProcessActivity,
  type ProcessReport,
  type ProcessWorkforce,
} from '@repo/entities/process-map';
import { liveWorkflowWorkspace } from './process-workspace-live';
import { workflowSources } from './process-workflow-sources';

const map = processMapSchema.parse({
  processId: 'Process_Checkout',
  processVersion: 1,
  name: 'Checkout',
  analysisEnabled: true,
  detection: null,
  nodes: [
    { id: 'start', type: 'startEvent', name: 'start', eventDefinition: null, bounds: null, labelBounds: null },
    { id: 'Task_Work', type: 'userTask', name: 'Kiểm tra', eventDefinition: null, bounds: null, labelBounds: null },
  ].map((node, index) => ({ ...node, bounds: { x: index * 100, y: 0, width: 80, height: 60 } })),
  edges: [{ id: 'a', sourceId: 'start', targetId: 'Task_Work', name: null, waypoints: [], labelBounds: null }],
});
const activity: ProcessActivity = { activeTokens: {}, cases: [] };
const standard = (referenceSeconds: number) => ({
  elementId: 'Task_Work',
  metricType: 'PROCESSING' as const,
  selectedKind: 'RECENT' as const,
  referenceSeconds,
  manualSeconds: null,
  bestSeconds: null,
  recentSeconds: referenceSeconds,
  warningBands: [20, 40, 60, 80],
});
const report = (overrides: Record<string, unknown> = {}) =>
  processReportSchema.parse({
    processVersion: 1,
    from: '2026-10-20T17:00:00Z',
    until: '2026-10-27T10:00:00Z',
    available: true,
    rows: [],
    standards: [standard(30)],
    ...overrides,
  });
const workforce = {
  items: [],
  page: 0,
  size: 50,
  hasNext: false,
  observedAt: '2026-10-27T10:00:00Z',
} as ProcessWorkforce;
const read = <T>(data: T | undefined, dataUpdatedAt = 1) => ({ data, dataUpdatedAt });

describe('workflow sources', () => {
  it('keeps what a read last delivered, whatever a later read did', () => {
    const week = report();
    const [source] = workflowSources({
      maps: [read(map)],
      activities: [read(activity, 5)],
      reports: [read(week, 7)],
      workforce: [read(workforce)],
    });
    expect(source).toMatchObject({
      map,
      activity,
      report: week,
      workforce,
      activityReceivedAt: 5,
      reportReceivedAt: 7,
    });
  });

  it('leaves out a process whose map has not been read, and a report of another diagram version', () => {
    const sources = workflowSources({
      maps: [read(undefined), read(map)],
      activities: [read(undefined), read(undefined)],
      reports: [read(report()), read(report({ processVersion: 2 }))],
      workforce: [read(undefined), read(undefined)],
    });
    expect(sources).toHaveLength(1);
    expect(sources[0]?.report).toBeUndefined();
  });

  it("takes today's standards from the one-day read, and the week's own when that read delivered none", () => {
    const week = report();
    const delivered = report({ standards: [standard(20)] });
    const reads = {
      maps: [read(map)],
      activities: [read(undefined)],
      reports: [read(week)],
      workforce: [read(undefined)],
    };
    const standardsOf = (day: ProcessReport | undefined) =>
      workflowSources({ ...reads, dayStandards: [read(day)] })[0]?.report?.standards[0]?.referenceSeconds;
    expect(standardsOf(delivered)).toBe(20);
    expect(standardsOf(undefined)).toBe(30);
    expect(standardsOf(report({ standards: [] }))).toBe(30);
    expect(standardsOf(report({ available: false, standards: [standard(5)] }))).toBe(30);
    expect(workflowSources(reads)[0]?.report).toBe(week);
  });

  it('hands the same report to the view while neither read changed, so the view is not rebuilt', () => {
    const week = report();
    const day = report({ standards: [standard(20)] });
    const reads = {
      maps: [read(map)],
      activities: [read(activity)],
      reports: [read(week)],
      dayStandards: [read(day)],
      workforce: [read(undefined)],
    };
    const first = workflowSources(reads)[0]!;
    const second = workflowSources(reads)[0]!;
    expect(second.report).toBe(first.report);
    const built = liveWorkflowWorkspace([first]).processes[0];
    expect(liveWorkflowWorkspace([second]).processes[0]?.standards).toBe(built?.standards);
    const newDay = report({ standards: [standard(20)] });
    expect(workflowSources({ ...reads, dayStandards: [read(newDay)] })[0]?.report).not.toBe(first.report);
  });
});
