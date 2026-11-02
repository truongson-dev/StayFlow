import { describe, expect, it } from 'vitest';
import { stageWait } from './process-stage-wait';

const stage = { branch: { steps: [{ id: 'P:A2', label: 'Quét', elementIds: ['A2'] }] } } as never;
const standards = (metric: 'WAITING' | 'PROCESSING', referenceSeconds: number | null) => ({
  standards: [{ stepId: 'P:A2', metric, referenceSeconds, warningBands: [20, 50, 100] }],
});

describe('stageWait', () => {
  it('judges the wait before a stage against the waiting standard of its first step', () => {
    expect(stageWait(standards('WAITING', 100), stage, [{ stepId: 'P:A2', waitSeconds: 60 }])).toMatchObject({
      waitSeconds: 60,
      standardSeconds: 100,
      tone: 'good',
    });
    expect(stageWait(standards('WAITING', 100), stage, [{ stepId: 'P:A2', waitSeconds: 180 }])?.tone).toBe('warn');
  });

  it('never borrows the processing standard for the wait', () => {
    const result = stageWait(standards('PROCESSING', 100), stage, [{ stepId: 'P:A2', waitSeconds: 60 }]);
    expect(result).toMatchObject({ waitSeconds: 60, standardSeconds: null, tone: undefined });
  });

  it('leaves the tone unknown without a measured wait or a known standard', () => {
    expect(stageWait(standards('WAITING', 100), stage, [])).toMatchObject({ waitSeconds: null, tone: undefined });
    expect(stageWait(standards('WAITING', null), stage, [{ stepId: 'P:A2', waitSeconds: 60 }])?.tone).toBeUndefined();
  });

  it('has no wait for a stage without a first step', () => {
    expect(stageWait({ standards: [] }, { branch: { steps: [] } } as never, [])).toBeUndefined();
  });
});
