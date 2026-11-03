import { describe, expect, it } from 'vitest';
import { rankedSteps } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';
import type { WorkflowProcess } from './process-workspace-model';

const step = (id: string, label: string) => ({ id, label, elementIds: [id] });
const process = {
  stages: [
    { id: 'A', label: 'Tiếp nhận', icon: 'person', branch: { steps: [step('A1', 'Nhập'), step('A2', 'Quét')] } },
    { id: 'B', label: 'Bàn giao', icon: 'key', branch: { steps: [step('B1', 'Giao chìa')] } },
  ],
} as unknown as WorkflowProcess;

const measured = (stepId: string, tone: PeriodStep['tone'], deviation: number): PeriodStep =>
  ({ stepId, label: stepId, meanSeconds: 60, standardSeconds: 50, tone, deviation }) as PeriodStep;

describe('rankedSteps', () => {
  it('puts the steps furthest above their standard first and unmeasured steps last', () => {
    const rows = rankedSteps(process, [measured('A1', 'watch', 10), measured('B1', 'bad', 80)]);
    expect(rows.map((row) => row.stepId)).toEqual(['B1', 'A1', 'A2']);
    expect(rows[2]?.measured).toBeUndefined();
  });

  it('puts a step with running cases above an equally slow one without', () => {
    const rows = rankedSteps(
      process,
      [measured('A1', 'bad', 90), measured('A2', 'bad', 40), measured('B1', 'warn', 70)],
      new Map([['A2', ['good' as const]]]),
    );
    expect(rows.map((row) => row.stepId)).toEqual(['A2', 'A1', 'B1']);
  });

  it('keeps severity above running cases', () => {
    const rows = rankedSteps(
      process,
      [measured('A1', 'bad', 90), measured('B1', 'watch', 20)],
      new Map([['B1', ['watch' as const]]]),
    );
    expect(rows.map((row) => row.stepId)).toEqual(['A1', 'B1', 'A2']);
  });
});
