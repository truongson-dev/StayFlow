import { describe, expect, it } from 'vitest';
import { deviationPercent, gradedRuns, violatedPercent, violationTone } from './process-step-standard';

const verdict = (...days: number[][]) => violationTone(gradedRuns(days));

describe('violationTone', () => {
  it('stays green below thirty percent, even with a few red runs', () => {
    expect(verdict([8, 0, 0, 1, 1])).toBe('good');
    expect(gradedRuns([[8, 0, 0, 1, 1]]).bad).toBe(2);
  });

  it('turns at exactly thirty percent and takes the commonest violation', () => {
    expect(verdict([7, 3, 0, 0, 0])).toBe('watch');
    expect(verdict([6, 2, 1, 1, 0])).toBe('watch');
    expect(verdict([6, 1, 2, 1, 0])).toBe('warn');
  });

  it('counts the last two cells as one red and takes the heavier on a tie', () => {
    expect(verdict([5, 2, 1, 1, 1])).toBe('bad');
    expect(verdict([6, 1, 2, 1, 0])).toBe('warn');
    expect(verdict([6, 2, 2, 0, 0])).toBe('warn');
  });

  it('adds the days of a span together', () => {
    expect(verdict([2, 0, 0, 0, 0], [2, 0, 0, 2, 0])).toBe('bad');
  });

  it('gives no verdict below five graded runs or on days never graded', () => {
    expect(verdict([1, 1, 1, 1, 0])).toBeUndefined();
    expect(verdict([], [])).toBeUndefined();
  });
});

describe('percent text agrees with the bands', () => {
  it('rounds down so a run just under a band keeps its colour', () => {
    expect(deviationPercent(119.6, 100)).toBe(19);
    expect(deviationPercent(120, 100)).toBe(20);
    expect(deviationPercent(159.5, 100)).toBe(59);
    expect(violatedPercent(gradedRuns([[19, 8, 0, 0, 0]]))).toBe(29);
    expect(verdict([19, 8, 0, 0, 0])).toBe('good');
  });
});
