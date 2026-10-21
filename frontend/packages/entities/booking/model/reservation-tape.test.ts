import { describe, expect, it } from 'vitest';
import { tapeChartSchema, tapeChartSegmentSchema, tapeChartReservationSegmentSchema } from '../index';
const native = {
  reservationId: null,
  code: null,
  guestName: null,
  guestNameSource: 'NONE',
  roomTypeId: 'type',
  checkIn: '2026-10-21T04:00:00Z',
  checkOut: '2026-10-22T05:00:00Z',
  status: 'IN_HOUSE',
  roomStatus: 'IN_HOUSE',
  overdue: false,
  historyComplete: false,
};
describe('native tape contract', () => {
  it('keeps an anonymous native stay separate from strict commercial booking segments', () => {
    expect(tapeChartReservationSegmentSchema.parse(native)).toEqual(native);
    expect(tapeChartSegmentSchema.safeParse(native).success).toBe(false);
    expect(tapeChartSegmentSchema.safeParse({ bookingId: null }).success).toBe(false);
  });
  it('defaults absent older-native history to unknown instead of a verified vacancy', () => {
    const chart = tapeChartSchema.parse({
      from: '2026-10-21',
      to: '2026-10-22',
      unassigned: [],
      rooms: [
        {
          roomId: 'room',
          roomCode: '101',
          roomTypeId: 'type',
          statusCode: 'OCCUPIED',
          isActive: true,
          businessStates: [],
          segments: [],
        },
      ],
    });
    expect(chart.rooms[0]?.reservationSegments).toEqual([]);
    expect(chart.reservationHistory).toEqual({ complete: false, knownFrom: null });
  });
  it('retains supplied native history coverage and links without inventing booking ids', () => {
    const chart = tapeChartSchema.parse({
      from: '2026-10-21',
      to: '2026-10-22',
      unassigned: [],
      reservationHistory: { complete: true, knownFrom: native.checkIn },
      rooms: [
        {
          roomId: 'room',
          roomCode: '101',
          roomTypeId: 'type',
          statusCode: 'OCCUPIED',
          isActive: true,
          businessStates: [],
          segments: [],
          reservationSegments: [native],
        },
      ],
    });
    expect(chart.reservationHistory.complete).toBe(true);
    expect(chart.rooms[0]?.reservationSegments[0]).not.toHaveProperty('bookingId');
  });
});
