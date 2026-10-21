import { expect, it } from 'vitest';
import { seasonState } from './season.schema';

const season = { isActive: true, fromDate: '2026-12-20', toDate: '2027-01-05' };

it('names a seasonal rule by the business date, both bounds inclusive (R6 Low)', () => {
  expect(seasonState(season, '2026-10-05')).toBe('NOT_STARTED');
  expect(seasonState(season, '2026-12-20')).toBe('ACTIVE');
  expect(seasonState(season, '2027-01-05')).toBe('ACTIVE');
  expect(seasonState(season, '2027-01-06')).toBe('ENDED');
  expect(seasonState({ ...season, isActive: false }, '2026-12-25')).toBe('PAUSED');
});
