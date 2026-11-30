import { describe, expect, it } from 'vitest';
import type { StaffPerformanceItem } from '@repo/entities/process-map';
import { hasLiveReading, peakPoint, roleOptions, staffSummary, workSeconds } from './staff-performance-view';

const person = (patch: Partial<StaffPerformanceItem>): StaffPerformanceItem => ({
  id: 'p',
  name: 'An',
  roleCodes: ['housekeeper'],
  onDuty: true,
  shiftStartedAt: null,
  shiftEndsAt: null,
  openCount: 0,
  completedCount: 0,
  meanSeconds: null,
  currentLoadPercent: 0,
  averageLoadPercent: null,
  peakLoadPercent: null,
  series: [],
  openWork: [],
  recentWork: [],
  ...patch,
});

describe('live reading', () => {
  it('is absent only for someone off shift with nothing open', () => {
    expect(hasLiveReading(person({}))).toBe(true);
    expect(hasLiveReading(person({ onDuty: false }))).toBe(false);
    expect(hasLiveReading(person({ onDuty: false, openCount: 1 }))).toBe(true);
  });
});

describe('role options', () => {
  it('lists each role that occurs once, sorted by label', () => {
    const options = roleOptions(
      [
        person({ id: 'a', roleCodes: ['housekeeper'] }),
        person({ id: 'b', roleCodes: ['receptionist', 'housekeeper'] }),
        person({ id: 'c', roleCodes: [] }),
      ],
      (key) => key,
    );
    expect(options.map((option) => option.value).sort()).toEqual(['housekeeper', 'receptionist']);
    expect(options).toHaveLength(2);
  });
});

describe('work time', () => {
  it('runs to the end of finished work and to now for open work', () => {
    const work = { taskId: 't', caseId: 'c', processId: 'p', elementId: 'e', startedAt: '2026-01-01T00:00:00Z' };
    expect(workSeconds({ ...work, endedAt: '2026-01-01T00:10:00Z' }, 0)).toBe(600);
    expect(workSeconds({ ...work, endedAt: null }, Date.parse('2026-01-01T00:05:00Z'))).toBe(300);
  });
});

describe('peak point', () => {
  it('is the first of the busiest buckets and absent while nothing was loaded', () => {
    const series = [10, 40, 40, 20].map((loadPercent, index) => ({ at: `t${index}`, loadPercent }));
    expect(peakPoint(person({ series }))?.at).toBe('t1');
    expect(peakPoint(person({ series: [{ at: 't0', loadPercent: 0 }] }))).toBeUndefined();
  });
});

describe('staff summary', () => {
  const people = [
    person({ id: 'a', name: 'An', openCount: 3, completedCount: 8, currentLoadPercent: 89, averageLoadPercent: 60 }),
    person({ id: 'b', name: 'Bình', openCount: 2, completedCount: 5, currentLoadPercent: 62, averageLoadPercent: 40 }),
    person({ id: 'c', name: 'Cúc', openCount: 0, completedCount: 1, currentLoadPercent: 0, onDuty: false }),
  ];

  it('adds up the roster and leaves people without an average out of the mean', () => {
    expect(staffSummary(people)).toEqual({
      onDuty: 2,
      total: 3,
      completed: 14,
      open: 5,
      holding: 2,
      averagePercent: 50,
    });
  });
});
