import type { BusinessDayIssue } from '@repo/entities/business-day';

/** App-owned routing: a checklist never creates an unavailable action from a record ID alone. */
export function businessDayIssueDestination(
  issue: BusinessDayIssue,
  can: (permission: string) => boolean,
  owner: boolean,
): string | undefined {
  if (issue.kind === 'arrivals' || issue.kind === 'departures')
    return can('booking.booking.read') ? `/hotel/bookings/${encodeURIComponent(issue.referenceId)}` : undefined;
  if (issue.kind === 'cashShift') return can('finance.cash_shift.read') ? '/hotel/finance/cash-shifts' : undefined;
  return owner && can('property.room.read') ? `/owner/rooms/resolve/${encodeURIComponent(issue.label)}` : undefined;
}

export function roomSearchFromPath(path: string): string | undefined {
  const prefix = '/owner/rooms/resolve/';
  if (!path.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(path.slice(prefix.length));
  } catch {
    return undefined;
  }
}

export function bookingIdFromPath(path: string): string | undefined {
  const prefix = '/hotel/bookings/';
  if (!path.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(path.slice(prefix.length)) || undefined;
  } catch {
    return undefined;
  }
}
