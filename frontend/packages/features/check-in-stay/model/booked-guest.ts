import { bookingStayGuest, type BookingDetail } from '@repo/entities/booking';
import { emptyPerson, withNationality, type ManualPerson } from '../manual-person';

/**
 * The person a booking's first room is received for, filled in from the booking's own guest profile: its staying guest
 * (`bookingStayGuest`, the profile the backend ties the stay to). Null when the profile has no name to type back, so the
 * stay then makes a profile of its own, and once anyone sits in a room of the booking: the booking names one guest, and
 * the people of the next room are someone else's to type.
 *
 * [profile] is the saved profile where this reader may see it, which adds the nationality and the document types it
 * accepts. Date of birth, gender, address and documents live in the guest's sealed identity, whose every view is audited
 * (Q55), so they are never read to fill a form.
 */
export function bookedGuestPerson(
  booking: Pick<BookingDetail, 'booker' | 'stayingGuest' | 'rooms'> | undefined,
  profile?: { id: string; nationality: string | null } | null,
): ManualPerson | null {
  if (!booking || booking.rooms.some((room) => room.occupants.length > 0)) return null;
  const guest = bookingStayGuest(booking);
  const fullName = guest.fullName?.trim();
  if (!fullName) return null;
  const nationality = profile?.id === guest.guestId ? profile.nationality : null;
  return {
    ...(nationality ? withNationality(emptyPerson(), nationality) : emptyPerson()),
    fullName,
    phone: guest.phone ?? '',
    profile: { guestId: guest.guestId, fullName },
  };
}
