import { describe, expect, it } from 'vitest';
import { progress, progressSteps } from './journey';

describe('check-in declaration journey', () => {
  it('keeps seven sequential progress steps with entry outside the progress bar', () => {
    const reached = new Set(Object.values(progress).filter((step) => step > 0));
    expect([...reached].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(progressSteps).toBe(reached.size);
    expect(progress.welcome).toBe(0);
    expect(progress.group).toBe(progressSteps);
  });

  it("keeps a group's way of paying inside the final step", () => {
    expect(progress.payment).toBe(progress.group);
  });

  it('gives the dates and the trip details their own steps (R7-console-07)', () => {
    expect(progress.dates).toBe(1);
    expect(progress.purpose).toBe(2);
    expect(new Set([progress.method, progress.scan, progress.identity, progress.contact]).size).toBe(1);
    expect(progress.group).toBeGreaterThan(progress.contact);
    expect(progress.room).toBeGreaterThan(progress.purpose);
    expect(progress.channel).toBeGreaterThan(progress.room);
    expect(progress.method).toBeGreaterThan(progress.channel);
  });

  it('asks about companions in their own step between the person and the final step', () => {
    expect(progress.companions).toBeGreaterThan(progress.contact);
    expect(progress.companions).toBeLessThan(progress.group);
  });
});
