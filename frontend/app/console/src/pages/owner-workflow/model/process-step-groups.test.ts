import { describe, expect, it } from 'vitest';
import type { RankedStep } from './process-stage-health';
import {
  defaultStepTab,
  overStandardSeconds,
  searchSteps,
  stepGroups,
  stepItemKind,
  stepScaleShare,
} from './process-step-groups';
import type { PeriodStep } from './process-step-performance';

const row = (
  stepId: string,
  tone: RankedStep['tone'],
  mean?: number,
  standard: number | null = 50,
  stageLabel = 'Tiếp nhận',
  label = stepId,
): RankedStep => ({
  stepId,
  label,
  stageLabel,
  tone,
  lateRunning: 0,
  measured: mean == null ? undefined : ({ stepId, meanSeconds: mean, standardSeconds: standard } as PeriodStep),
});

describe('overStandardSeconds', () => {
  it('is the mean minus the standard, and absent without either', () => {
    expect(overStandardSeconds(row('A', 'bad', 120))).toBe(70);
    expect(overStandardSeconds(row('A', 'good', 40))).toBe(-10);
    expect(overStandardSeconds(row('A', undefined, 40, null))).toBeUndefined();
    expect(overStandardSeconds(row('A', 'bad'))).toBeUndefined();
  });
});

describe('stepGroups', () => {
  it('sorts slow and very slow steps by the seconds over their standard, not by tone', () => {
    const groups = stepGroups([
      row('warn-big', 'warn', 200),
      row('bad-small', 'bad', 80),
      row('warn-mid', 'warn', 120),
    ]);
    expect(groups.priority.map((item) => item.stepId)).toEqual(['warn-big', 'warn-mid', 'bad-small']);
  });

  it('keeps the existing order when nothing can be measured and leaves steps on standard or without a verdict out', () => {
    const groups = stepGroups([
      row('b', 'bad'),
      row('a', 'bad'),
      row('w', 'watch', 60),
      row('g', 'good', 30),
      row('n', undefined),
    ]);
    expect(groups.priority.map((item) => item.stepId)).toEqual(['b', 'a']);
    expect(groups.watch.map((item) => item.stepId)).toEqual(['w']);
  });
});

describe('defaultStepTab', () => {
  it('opens on the steps to look at, and on all of them when none needs a look', () => {
    expect(defaultStepTab([row('A', 'good', 30), row('B', 'watch', 55)])).toBe('attention');
    expect(defaultStepTab([row('A', 'good', 30), row('B', undefined)])).toBe('all');
  });
});

describe('searchSteps', () => {
  const rows = [row('A', 'good', 30, 50, 'X', 'Đối sánh thông tin'), row('B', 'good', 30, 50, 'X', 'Tạo mã check-in')];
  it('matches ignoring case and diacritics', () => {
    expect(searchSteps(rows, 'doi sanh').map((item) => item.stepId)).toEqual(['A']);
    expect(searchSteps(rows, ' CHECK-IN ').map((item) => item.stepId)).toEqual(['B']);
  });
  it('keeps every step for an empty query and none for a miss', () => {
    expect(searchSteps(rows, '  ')).toHaveLength(2);
    expect(searchSteps(rows, 'zzz')).toHaveLength(0);
  });
});

describe('stepScaleShare and stepItemKind', () => {
  it('puts the standard at half of the track and never runs off it', () => {
    const share = (mean: number, standard: number | null) =>
      stepScaleShare({ meanSeconds: mean, standardSeconds: standard } as PeriodStep);
    expect(share(50, 50)).toBe(50);
    expect(share(500, 50)).toBe(100);
    expect(share(0, 50)).toBeCloseTo(6);
    expect(share(40, null)).toBeUndefined();
  });
  it('draws steps to look at in full, on-standard ones compact and unjudged ones plain', () => {
    expect(stepItemKind(row('A', 'watch', 55))).toBe('detail');
    expect(stepItemKind(row('A', 'good', 30))).toBe('compact');
    expect(stepItemKind(row('A', undefined))).toBe('plain');
  });
});
