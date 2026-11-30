import { expect, it } from 'vitest';
import { arrivalRatePlan, arrivalTerms } from './arrival-terms';

const context = { nativePms: true, timeZone: 'Asia/Ho_Chi_Minh' };

it('offers the plans the backend sells, in the desk order', () => {
  expect(
    arrivalTerms({ ...context, arrivalRatePlans: ['OVERNIGHT', 'DAY', 'HOUR'], arrivalRoomStatuses: ['READY'] }),
  ).toEqual({
    ratePlans: ['HOUR', 'DAY', 'OVERNIGHT'],
    roomStatuses: ['READY'],
  });
});

it('asks no plan where an external PMS keeps the money, whatever nativePms says', () => {
  expect(arrivalTerms({ ...context, arrivalRatePlans: [], arrivalRoomStatuses: ['READY', 'OCCUPIED'] })).toEqual({
    ratePlans: [],
    roomStatuses: ['READY', 'OCCUPIED'],
  });
});

it('keeps the earlier walk-in against an older server that sends neither list', () => {
  expect(arrivalTerms({ ...context, nativePms: false })).toEqual({
    ratePlans: ['HOUR', 'DAY', 'OVERNIGHT'],
    roomStatuses: ['READY'],
  });
});

it('offers no plan and only READY rooms before the context is known', () => {
  expect(arrivalTerms(undefined)).toEqual({ ratePlans: [], roomStatuses: ['READY'] });
});

it('names the chosen plan in the request where the hotel sells plans', () => {
  const terms = arrivalTerms({ ...context, arrivalRatePlans: ['HOUR', 'DAY', 'OVERNIGHT'] });
  expect(arrivalRatePlan(terms, 'OVERNIGHT')).toEqual({ ratePlan: 'OVERNIGHT' });
});

it('sends no plan, so no price, for an external PMS or before the terms are known', () => {
  expect(arrivalRatePlan(arrivalTerms({ ...context, arrivalRatePlans: [] }), 'DAY')).toEqual({});
  expect(arrivalRatePlan(arrivalTerms(undefined), 'DAY')).toEqual({});
});
