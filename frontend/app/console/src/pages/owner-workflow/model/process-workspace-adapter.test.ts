import { describe, expect, it } from 'vitest';
import { processMapSchema, processReportSchema, type ProcessActivity } from '@repo/entities/process-map';
import { liveWorkflowWorkspace, workflowDailyCsv } from './process-workspace-live';

const node = (id: string, type: string, x: number) => ({
  id,
  type,
  name: id === 'Task_Work' ? 'Kiểm tra phòng' : id,
  eventDefinition: null,
  bounds: { x, y: 0, width: 80, height: 60 },
  labelBounds: null,
});
const map = processMapSchema.parse({
  processId: 'Process_Checkout',
  processVersion: 1,
  name: 'Checkout',
  analysisEnabled: true,
  detection: null,
  nodes: [node('start', 'startEvent', 0), node('Task_Work', 'userTask', 100), node('end', 'endEvent', 200)],
  edges: [
    { id: 'a', sourceId: 'start', targetId: 'Task_Work', name: null, waypoints: [], labelBounds: null },
    { id: 'b', sourceId: 'Task_Work', targetId: 'end', name: null, waypoints: [], labelBounds: null },
  ],
});
const activity: ProcessActivity = {
  activeTokens: { Task_Work: 1 },
  cases: [
    {
      caseId: 'case',
      status: 'RUNNING',
      lastSequence: 1,
      steps: [
        {
          elementId: 'Task_Work',
          sequence: 1,
          incomingFlowIds: ['a'],
          status: 'ACTIVE',
          enteredAt: '2020-01-01T00:00:00Z',
          instanceId: 'instance',
          assigneeId: 'staff',
          assignmentKnown: true,
        },
      ],
    },
  ],
};
const row = {
  elementId: 'Task_Work',
  metricType: 'PROCESSING',
  completedVisits: 2,
  sampleCount: 2,
  medianSeconds: null,
  p95Seconds: null,
  meanSeconds: 30,
  durationBins: [
    { lowerBoundSeconds: 0, upperBoundSeconds: 30, count: 1 },
    { lowerBoundSeconds: 30, upperBoundSeconds: null, count: 1 },
  ],
};
const report = processReportSchema.parse({
  processVersion: 1,
  from: '2026-10-26T17:00:00Z',
  until: '2026-10-27T10:00:00Z',
  available: true,
  rows: [row],
  active: [
    {
      caseId: 'case',
      instanceId: 'instance',
      elementId: 'Task_Work',
      metricType: 'PROCESSING',
      elapsedSeconds: 99,
      historicalMeanSeconds: 30,
      percentOfHistoricalMean: 330,
      thresholdSeconds: null,
      slow: null,
    },
  ],
  dailyRows: [
    {
      statDate: '2026-10-27',
      elementId: 'Task_Work',
      metricType: 'PROCESSING',
      sampleCount: 2,
      totalDurationMs: 60000,
      durationBins: row.durationBins,
    },
  ],
});

describe('live workflow presentation adapter', () => {
  it('reuses DiFlow historical heat without a daily report and keeps live thresholds separate', () => {
    const detection = {
      processVersion: 1,
      unlocked: true,
      finishedCases: 40,
      requiredCases: 20,
      transitions: [
        {
          fromElementId: null,
          elementId: 'Task_Work',
          status: 'RED' as const,
          score: 3,
          confidence: 1,
          currentCount: 20,
          baselineCount: 20,
          currentMedianSeconds: 60,
          baselineMedianSeconds: 20,
          slowdownRatio: 3,
          delayedCount: 15,
          reasons: [],
        },
      ],
    };
    const data = liveWorkflowWorkspace([{ map: { ...map, detection }, activity }]);
    const process = data.processes[0]!;
    expect(process.historyStatuses?.['Process_Checkout:Task_Work']).toBe('RED');
    expect(process.historyStatuses?.[process.stages[0]!.id]).toBe('RED');
    expect(Object.values(data.visitStatuses)).toEqual([null]);
    expect(process.visits).toHaveLength(1);
    for (const invalid of [
      { ...detection, processVersion: 2 },
      { ...detection, unlocked: false },
    ]) {
      expect(
        liveWorkflowWorkspace([{ map: { ...map, detection: invalid }, activity }]).processes[0]?.historyStatuses,
      ).toBeUndefined();
    }
  });

  it('keeps missing READY, stage durations and manual thresholds unknown', () => {
    const data = liveWorkflowWorkspace([{ map, activity, report }]);
    expect(data.waitingReports).toEqual({});
    expect(data.reports['Process_Checkout:Task_Work']?.thresholdSeconds).toBeNull();
    expect(data.reports[data.processes[0]!.defaultStageId]).toBeUndefined();
    expect(Object.values(data.visitStatuses)).toEqual([null]);
    expect(data.processes[0]?.visits[0]?.elapsedSeconds).toBe(99); // never wall time since 2020
  });

  it('uses the applied START threshold result and shows nothing running without a snapshot', () => {
    const pinned = { ...report, active: [{ ...report.active[0]!, thresholdSeconds: 60, slow: true }] };
    const data = liveWorkflowWorkspace([{ map, activity, report: pinned }]);
    expect(Object.values(data.visitStatuses)).toEqual(['RED']);
    expect(data.processes[0]?.visits[0]?.thresholdSeconds).toBe(60);
    const without = liveWorkflowWorkspace([{ map, report: pinned }]).processes[0];
    expect(without?.visits).toEqual([]);
    expect(without?.liveAvailable).toBe(false);
    expect(without?.liveActivity).toBeUndefined();
  });

  it('keeps showing the last snapshot it was given, whatever the stream does next', () => {
    const data = liveWorkflowWorkspace([{ map, activity, report }]);
    const process = data.processes[0]!;
    expect(process.liveAvailable).toBe(true);
    expect(process.liveActivity?.cases).toHaveLength(1);
    expect(process.visits).toHaveLength(1);
  });

  it('uses live processing facts without the daily-statistics schema, and freezes paused clocks', () => {
    const snapshot = structuredClone(activity);
    Object.assign(snapshot.cases[0]!.steps[0]!, { processingElapsedSeconds: 59, processingThresholdSeconds: 60 });
    const source = { map, activity: snapshot, activityReceivedAt: 1000 };
    const data = liveWorkflowWorkspace([source], undefined, 3000);
    expect(data.processes[0]!.visits[0]!.elapsedSeconds).toBe(61);
    expect(Object.values(data.visitStatuses)).toEqual(['RED']);
    expect(data.performanceAvailable).toBe(true);
    expect(data.processes[0]!.reportAvailable).toBe(false);
    snapshot.cases[0]!.steps[0]!.lifecycle = 'SUSPEND';
    const paused = liveWorkflowWorkspace([source], undefined, 5000);
    expect(paused.processes[0]!.visits[0]!.elapsedSeconds).toBe(59);
    expect(Object.values(paused.visitStatuses)).toEqual([null]);
  });

  it('does not present disabled statistics as an empty successful report', () => {
    const data = liveWorkflowWorkspace([{ map, activity, report: { ...report, available: false } }]);
    expect(data.performanceAvailable).toBe(false);
    expect(data.reports).toEqual({});
    expect(data.processes[0]?.visits[0]?.elapsedSeconds).toBeNull();
    expect(data.processes[0]?.reportAvailable).toBe(false);
    expect(data.processes[0]?.dailyRows).toEqual([]);
  });

  it('keeps hotel-day step rows separate from process completion totals', () => {
    const data = liveWorkflowWorkspace([{ map, activity, report }]);
    const process = data.processes[0]!;
    expect(process.reportAvailable).toBe(true);
    expect(process.dailyRows).toEqual([
      {
        date: '2026-10-27',
        stepId: 'Process_Checkout:Task_Work',
        metric: 'PROCESSING',
        count: 2,
        totalSeconds: 60,
        bandCounts: [],
      },
    ]);
    expect(process.stages[0]?.branch.steps[0]?.icon).toBe('bed');
  });

  it('exports additive daily rows with their actual dates and unbounded bucket', () => {
    const csv = workflowDailyCsv([{ map, report }]);
    expect(csv).toContain('"2026-10-27","Task_Work","PROCESSING","2","60000","30000"');
    expect(csv).toContain('""upper_bound_ms"":null');
    expect(csv).not.toContain('WAITING');
  });
});
