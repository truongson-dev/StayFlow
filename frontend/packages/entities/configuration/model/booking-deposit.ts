/**
 * The deposit suggested for one room: [percent] of its room price, rounded half up in whole VND. Backend
 * `DepositTarget` rounds the same way, so a booking's total is the sum of its rooms, never a percent of the sum.
 */
export const roomDeposit = (roomTotal: number, percent: number): number => Math.floor((roomTotal * percent + 50) / 100);

/** The deposit suggested for a booking: what each room is asked for, added up. */
export const bookingDepositTotal = (rooms: readonly { roomTotal: number }[], percent: number): number =>
  rooms.reduce((total, room) => total + roomDeposit(room.roomTotal, percent), 0);
