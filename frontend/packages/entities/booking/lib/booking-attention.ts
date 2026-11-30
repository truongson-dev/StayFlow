import type { TapeChart } from '../model/booking.schema';

export type BookingAttention = 'RESERVED' | 'ARRIVING';

/** Keep only the booking rows counted by the dashboard, including rows whose physical room is still unassigned. */
export function filterBookingAttention(chart: TapeChart, state?: BookingAttention): TapeChart {
  if (!state) return chart;
  return {
    ...chart,
    rooms: chart.rooms.flatMap((room) => {
      if (!room.isActive) return [];
      const segments = room.segments.filter((segment) => segment.businessStates.includes(state));
      return segments.length ? [{ ...room, segments }] : [];
    }),
    unassigned: chart.unassigned.filter((segment) => segment.businessStates.includes(state)),
  };
}
