import { describe, expect, it } from 'vitest';
import { stepVerdict } from './process-step-verdict';
import type { RankedStep } from './process-stage-health';
import type { PeriodStep } from './process-step-performance';

const row = (measured?: Partial<PeriodStep>): RankedStep => ({
  stepId: 's',
  label: 'Dọn phòng',
  stageLabel: 'Xử lý',
  lateRunning: 0,
  measured: measured && ({ standardSeconds: 60, ...measured } as PeriodStep),
  tone: measured?.tone,
});

describe('stepVerdict', () => {
  it('says nothing was measured for a step without runs', () => {
    expect(stepVerdict(row())).toMatchObject({ kind: 'none', graded: 0 });
    expect(stepVerdict(undefined)).toMatchObject({ kind: 'none', graded: 0 });
  });

  it('keeps a step without a standard apart from one with too few runs', () => {
    const runs = { good: 2, watch: 0, warn: 0, bad: 0 };
    expect(stepVerdict(row({ standardSeconds: null, runs })).kind).toBe('noStandard');
    expect(stepVerdict(row({ runs }))).toMatchObject({ kind: 'few', graded: 2 });
  });

  it('reads the share of runs that broke the standard', () => {
    const good = { good: 8, watch: 2, warn: 0, bad: 0 };
    expect(stepVerdict(row({ runs: good, tone: 'good' }))).toMatchObject({ kind: 'good', percent: 20 });
    const bad = { good: 3, watch: 0, warn: 0, bad: 2 };
    expect(stepVerdict(row({ runs: bad, tone: 'bad' }))).toMatchObject({ kind: 'violated', percent: 40, tone: 'bad' });
  });
});
