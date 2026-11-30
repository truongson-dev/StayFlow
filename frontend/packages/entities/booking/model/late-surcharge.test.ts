import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { lateSurchargeAsked, lateSurchargeDue } from './late-surcharge';

const conflict = (code: string, params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({ kind: 'http', status: 409, code, message: 'conflict', ...(params ? { params } : {}) });

const group = {
  tier: 'HALF_DAY',
  amount: 650000,
  autoApplyToFolio: false,
  rooms: [
    { bookingRoomId: 'br-1', roomCode: '101', tier: 'HALF_DAY', amount: 250000 },
    { bookingRoomId: 'br-2', roomCode: '105', tier: 'HALF_DAY', amount: 400000 },
    { bookingRoomId: 'br-3', roomCode: null, tier: 'NONE', amount: 0 },
  ],
};

describe('late check-out surcharge', () => {
  it('waits for the desk only when owed and not auto-applied', () => {
    expect(lateSurchargeDue({ tier: 'HOURLY', amount: 200000, autoApplyToFolio: false })).toEqual({
      amount: 200000,
      rooms: [],
    });
    expect(lateSurchargeDue({ tier: 'HOURLY', amount: null, autoApplyToFolio: false })).toEqual({
      amount: null,
      rooms: [],
    });
    expect(lateSurchargeDue({ tier: 'HOURLY', amount: 200000, autoApplyToFolio: true })).toBeNull();
    expect(lateSurchargeDue({ tier: 'NONE', amount: 0, autoApplyToFolio: false })).toBeNull();
    expect(lateSurchargeDue(null)).toBeNull();
  });

  it('breaks a group down into the rooms that owe their own surcharge', () => {
    expect(lateSurchargeDue(group)).toEqual({
      amount: 650000,
      rooms: [
        { bookingRoomId: 'br-1', roomCode: '101', amount: 250000 },
        { bookingRoomId: 'br-2', roomCode: '105', amount: 400000 },
      ],
    });
    const hidden = { ...group, amount: null, rooms: group.rooms.map((room) => ({ ...room, amount: null })) };
    expect(lateSurchargeDue(hidden)?.rooms.map((room) => room.amount)).toEqual([null, null, null]);
  });

  it('reads the surcharge the backend asks to confirm, without its amount for a desk that cannot see the folio', () => {
    expect(lateSurchargeAsked(conflict('BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED', { amount: 200000 }))).toEqual({
      amount: 200000,
      rooms: [],
    });
    expect(lateSurchargeAsked(conflict('BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED'))).toEqual({
      amount: null,
      rooms: [],
    });
    expect(lateSurchargeAsked(conflict('BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED', { nights: 1 }))).toBeNull();
    expect(lateSurchargeAsked(new Error('offline'))).toBeNull();
  });

  it("keeps the checkout state's breakdown only while it adds up to the total asked", () => {
    const asked = conflict('BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED', { amount: 650000 });
    expect(lateSurchargeAsked(asked, group)?.rooms.map((room) => room.roomCode)).toEqual(['101', '105']);
    const later = conflict('BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED', { amount: 800000 });
    expect(lateSurchargeAsked(later, group)).toEqual({ amount: 800000, rooms: [] });
  });
});
