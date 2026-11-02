import { describe, expect, it } from 'vitest';
import { compactCount, slowStepCount, stageFinished, stepToneCounts } from './process-day-summary';
import { rankedSteps } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';
import type { WorkflowProcess, WorkflowVisit } from './process-workspace-model';

const step = (id: string, label: string) => ({ id, label, elementIds: [id] });
const process = {
  id: 'P',
  stages: [
    {
      id: 'P:stage',
      label: 'Tiếp nhận',
      icon: 'person',
      elementIds: ['A1', 'A2'],
      branch: { steps: [step('P:A1', 'Nhập'), step('P:A2', 'Quét')] },
    },
  ],
  visits: [] as WorkflowVisit[],
  standards: [{ stepId: 'P:A1', metric: 'PROCESSING', referenceSeconds: 100, warningBands: [20, 50, 100] }],
} as unknown as WorkflowProcess;

const measured = (stepId: string, tone: PeriodStep['tone']): PeriodStep =>
  ({ stepId, label: stepId, meanSeconds: 60, standardSeconds: 50, tone, deviation: 10 }) as PeriodStep;

describe('step tones of the day', () => {
  it('counts late running cases apart without changing the verdict of the step', () => {
    const rows = rankedSteps(process, [measured('P:A1', 'watch')], new Map([['P:A1', ['bad', 'warn', 'good']]]));
    expect(rows.find((row) => row.stepId === 'P:A1')).toMatchObject({ tone: 'watch', lateRunning: 2 });
  });

  it('counts every step once and separates "no standard" from "no data"', () => {
    const rows = rankedSteps(process, [measured('P:A1', undefined)]);
    expect(stepToneCounts(rows)).toMatchObject({ noStandard: 1, noData: 1, total: 2 });
  });

  it('counts slow and very slow steps as over the standard, never the ones about to be late', () => {
    const counts = { good: 5, watch: 2, warn: 3, bad: 1, noStandard: 0, noData: 0, total: 11 };
    expect(slowStepCount(counts)).toBe(4);
  });
});

describe('stage counts', () => {
  it('counts what a stage finished as its busiest measured step, and leaves it unknown without data', () => {
    const rows = new Map([
      ['P:A1', { measured: { cases: 12 } }],
      ['P:A2', { measured: { cases: 9 } }],
      ['P:A3', {}],
    ]) as unknown as Map<string, import('./process-stage-health').RankedStep>;
    expect(stageFinished(['P:A1', 'P:A2', 'P:A3'], rows)).toBe(12);
    expect(stageFinished(['P:A3', 'P:A4'], rows)).toBeNull();
  });

  it('shortens large counts', () => {
    expect(compactCount(12, 'en-US')).toBe('12');
    expect(compactCount(1200, 'en-US')).toBe('1.2K');
  });
});
