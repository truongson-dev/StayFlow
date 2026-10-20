import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { earlyDepartureAsked } from './early-departure';

const conflict = (code: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({ kind: 'http', status: 409, code, message: 'conflict', ...(params ? { params } : {}) });

describe('early departure asked by the backend', () => {
  it('reads the nights and amounts to confirm', () => {
    expect(
      earlyDepartureAsked(
        conflict('BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED', {
          departureDate: '2026-09-26',
          nights: 2,
          roomTotal: 1500000,
          adjustedRoomTotal: 500000,
        }),
      ),
    ).toEqual({ departureDate: '2026-09-26', nights: 2, roomTotal: 1500000, adjustedRoomTotal: 500000 });
  });

  it('keeps the confirmation without amounts for a desk that cannot see the folio', () => {
    expect(
      earlyDepartureAsked(
        conflict('BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED', { departureDate: '2026-09-26', nights: 1 }),
      ),
    ).toEqual({ departureDate: '2026-09-26', nights: 1 });
  });

  it('ignores other failures', () => {
    expect(earlyDepartureAsked(conflict('BOOKING_INVALID_STATE', { reason: 'LAST_ROOM' }))).toBeNull();
    expect(earlyDepartureAsked(new Error('offline'))).toBeNull();
  });
});
