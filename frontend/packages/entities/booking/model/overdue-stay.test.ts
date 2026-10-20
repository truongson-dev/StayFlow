import { describe, expect, it } from 'vitest';
import { checkoutStateSchema } from './booking.schema';
import { overdueStayLines } from './overdue-stay';

const overdue = {
  scheduledCheckOut: '2026-10-26T05:00:00Z',
  departureAt: '2026-10-28T08:10:00Z',
  lateMinutes: 190,
  lateAmount: 300000,
  nights: [
    { date: '2026-10-26', amount: 1000000 },
    { date: '2026-10-27', amount: 1000000 },
  ],
};

describe('overdue stay checkout lines', () => {
  it('lists each night, the late hours after them and the total', () => {
    expect(overdueStayLines(overdue)).toEqual({
      nights: overdue.nights,
      late: { hours: 3, minutes: 10, amount: 300000 },
      total: 2300000,
    });
  });

  it('charges only the nights when the desk waives the surcharge', () => {
    expect(overdueStayLines(overdue, true)).toMatchObject({ late: { amount: 0 }, total: 2000000 });
  });

  it('leaves the surcharge out when nothing is left after the nights', () => {
    expect(overdueStayLines({ ...overdue, lateMinutes: 0, lateAmount: 0 }).late).toBeNull();
    expect(overdueStayLines({ ...overdue, lateAmount: 0 })).toMatchObject({ late: null, total: 2000000 });
  });

  it('hides the total while any amount is hidden', () => {
    const hidden = {
      ...overdue,
      lateMinutes: 180,
      lateAmount: null,
      nights: overdue.nights.map((night) => ({ ...night, amount: null })),
    };
    expect(overdueStayLines(hidden)).toMatchObject({ late: { hours: 3, minutes: 0, amount: null }, total: null });
    expect(overdueStayLines({ ...overdue, lateAmount: null }).total).toBeNull();
  });
});

describe('checkout state overdue contract', () => {
  const state = {
    bookingId: 'b-1',
    bookingStatus: 'CHECKED_IN',
    lateSurcharge: {
      tier: 'HOURLY',
      amount: 300000,
      autoApplyToFolio: true,
      rooms: [
        {
          bookingRoomId: 'br-1',
          roomCode: '201',
          tier: 'HOURLY',
          amount: 300000,
          overdue,
        },
        { bookingRoomId: 'br-2', roomCode: '202', tier: 'NONE', amount: 0 },
      ],
    },
  };

  it('reads the nights of a room left on and tolerates a room that owes none', () => {
    const rooms = checkoutStateSchema.parse(state).lateSurcharge?.rooms ?? [];
    expect(rooms[0]?.overdue?.nights.map((night) => night.date)).toEqual(['2026-10-26', '2026-10-27']);
    expect(rooms[1]?.overdue).toBeUndefined();
  });

  it('rejects an overdue stay without nights or with a fractional amount', () => {
    const room = state.lateSurcharge.rooms[0]!;
    const parse = (change: object) =>
      checkoutStateSchema.safeParse({
        ...state,
        lateSurcharge: { ...state.lateSurcharge, rooms: [{ ...room, overdue: { ...room.overdue, ...change } }] },
      }).success;
    expect(parse({})).toBe(true);
    expect(parse({ nights: [] })).toBe(false);
    expect(parse({ lateAmount: 1.5 })).toBe(false);
  });
});
