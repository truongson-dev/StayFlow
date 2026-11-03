import { describe, expect, it } from 'vitest';
import { caseStepRows, overStandard, stepsOverStandard } from './process-case-detail';

const step = (elementId: string, seconds: number | null, assigneeName: string | null = null) => ({
  elementId,
  label: elementId,
  elementType: null,
  startedAt: '2026-11-02T03:00:00Z',
  completedAt: seconds == null ? null : new Date(Date.parse('2026-11-02T03:00:00Z') + seconds * 1000).toISOString(),
  assigneeId: null,
  assigneeName,
});
const standard = { referenceSeconds: 100, warningBands: [20, 40, 60, 80] };
const rows = (steps: ReturnType<typeof step>[], known = ['Task_A']) =>
  caseStepRows(
    { steps },
    () => undefined,
    (id) => (known.includes(id) ? standard : undefined),
  );

describe('caseStepRows', () => {
  it('grades a finished step against its own standard', () => {
    expect(rows([step('Task_A', 119)])[0]).toMatchObject({ seconds: 119, deviation: 19, tone: 'good' });
    expect(rows([step('Task_A', 120)])[0]).toMatchObject({ deviation: 20, tone: 'watch' });
    expect(rows([step('Task_A', 160)])[0]).toMatchObject({ tone: 'bad' });
  });

  it('never judges a step without a standard or one still open', () => {
    expect(rows([step('Task_B', 500)])[0]?.tone).toBeUndefined();
    expect(rows([step('Task_A', null)])[0]).toMatchObject({ seconds: null, tone: undefined });
  });
});

describe('stepsOverStandard', () => {
  it('counts the steps past their standard and says nothing when none could be judged', () => {
    const judged = rows([step('Task_A', 90), step('Task_A', 300)]);
    expect(stepsOverStandard(judged)).toBe(1);
    expect(overStandard(judged)).toHaveLength(1);
    expect(stepsOverStandard(rows([step('Task_A', 90)]))).toBe(0);
    expect(stepsOverStandard(rows([step('Task_B', 90)]))).toBeNull();
  });
});
