import { describe, expect, it } from 'vitest';
import { processReportSchema, type ProcessMap } from '@repo/entities/process-map';
import { processStandardGroup } from './process-standard-rows';

const map = {
  processId: 'Process_CheckIn',
  processVersion: 3,
  name: 'Check-in',
  nodes: [
    { id: 'Task_A', type: 'task', name: 'Xác nhận', eventDefinition: null, bounds: null, labelBounds: null },
    { id: 'Task_B', type: 'task', name: 'Giao chìa', eventDefinition: null, bounds: null, labelBounds: null },
  ],
  edges: [],
  detection: null,
  analysisEnabled: true,
} as unknown as ProcessMap;

const standard = (elementId: string, kind: 'MANUAL' | 'RECENT', metricType = 'PROCESSING') => ({
  elementId,
  metricType,
  selectedKind: kind,
  referenceSeconds: 60,
  manualSeconds: kind === 'MANUAL' ? 45 : null,
  bestSeconds: null,
  recentSeconds: 60,
  warningBands: [20, 50],
});

describe('processStandardGroup', () => {
  it('lists only processing standards of drawn steps and the value each is judged by', () => {
    const report = processReportSchema.parse({
      available: true,
      processVersion: 3,
      from: '2026-10-28T00:00:00Z',
      until: '2026-10-29T00:00:00Z',
      rows: [],
      standards: [standard('Task_A', 'MANUAL'), standard('Task_B', 'RECENT'), standard('Task_B', 'RECENT', 'WAITING')],
    });

    expect(
      processStandardGroup(map, report).rows.map(({ elementId, manual, seconds }) => ({ elementId, manual, seconds })),
    ).toEqual([
      { elementId: 'Task_A', manual: true, seconds: 45 },
      { elementId: 'Task_B', manual: false, seconds: 60 },
    ]);
  });

  it('has no rows while the report is missing', () => {
    expect(processStandardGroup(map, undefined).rows).toEqual([]);
  });

  it("carries the measured mean and the hotel's own late-alert mark of the same version, and lists a step with only a mark", () => {
    const report = processReportSchema.parse({
      available: true,
      processVersion: 3,
      from: '2026-10-28T00:00:00Z',
      until: '2026-10-29T00:00:00Z',
      rows: [
        {
          elementId: 'Task_A',
          completedVisits: 4,
          medianSeconds: 50,
          p95Seconds: 90,
          meanSeconds: 55,
          sampleCount: 4,
          durationBins: [],
          metricType: 'PROCESSING',
        },
      ],
      standards: [standard('Task_A', 'RECENT')],
    });
    const mark = (elementId: string, processVersion: number, thresholdSeconds: number) => ({
      processId: 'Process_CheckIn',
      processVersion,
      elementId,
      metricType: 'PROCESSING' as const,
      thresholdSeconds,
    });

    expect(
      processStandardGroup(map, report, [mark('Task_A', 3, 120), mark('Task_A', 2, 999), mark('Task_B', 3, 300)]).rows,
    ).toEqual([
      {
        elementId: 'Task_A',
        label: 'Xác nhận',
        hasStandard: true,
        manual: false,
        seconds: 60,
        meanSeconds: 55,
        sampleCount: 4,
        thresholdSeconds: 120,
      },
      {
        elementId: 'Task_B',
        label: 'Giao chìa',
        hasStandard: false,
        manual: false,
        seconds: null,
        meanSeconds: null,
        sampleCount: 0,
        thresholdSeconds: 300,
      },
    ]);
  });
});
