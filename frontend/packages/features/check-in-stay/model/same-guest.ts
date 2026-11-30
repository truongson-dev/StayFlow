import { bookingStayGuest, type BookingDetail } from '@repo/entities/booking';
import {
  documentTypeOf,
  normalizeDocumentNumber,
  personDraftFromIdentity,
  type DocumentType,
} from '@repo/entities/checkin-group';
import type { Identity } from '@repo/entities/guest';
import type { CheckInPerson } from '../index';

/** The desk's answer to "is the declarer the guest the booking names?": `same` reuses the profile, `other` opens one. */
export type SameGuestAnswer = 'same' | 'other';

/** Digits of a document number the desk is shown, never more. */
const DOCUMENT_TAIL = 4;

/**
 * Who the declared representative may be: the booking's guest profile, asked of the desk once at check-in. A QR
 * declaration carries no profile id, and a name is never matched by itself (the same name can be another person), so
 * the desk says whether the two are one person.
 */
export interface SameGuestQuestion {
  /** The declared representative the question is about; no other declared person is asked. */
  identityId: string;
  /** The booking's profile the representative would reuse. */
  guestId: string;
  /** Whose profile that is: the booker, or the staying guest of a booking made for someone else. */
  holder: 'booker' | 'staying';
  /** The name the booking holds. */
  bookedName: string;
  /** What the representative declared; the document tail only for a reader allowed to see identities. */
  declared: { fullName: string; document: { type: DocumentType; tail: string } | null };
  /** Changes with the person or the profile asked about, so an answer never outlives its question. */
  key: string;
}

/**
 * The question for the people chosen into a room, or null when it cannot apply: the representative is not among them,
 * is already known as a guest profile, or was purged; the booking has no named guest to compare with; or that guest is
 * already seated in a room of the booking. [people] are the usable identities of the check-in group in room order.
 * [documents] is whether the reader may see an identity document (`guest.identity.read`); without it the name stands alone.
 */
export function sameGuestQuestion(
  booking: Pick<BookingDetail, 'booker' | 'stayingGuest' | 'rooms'> | undefined,
  people: readonly Identity[],
  documents: boolean,
): SameGuestQuestion | null {
  if (!booking) return null;
  const representative = people.find((person) => person.role === 'REPRESENTATIVE');
  if (!representative?.person || representative.purged || representative.guestId) return null;
  const guest = bookingStayGuest(booking);
  const bookedName = guest.fullName?.trim();
  if (!guest.guestId || !bookedName) return null;
  if (booking.rooms.some((room) => room.occupants.some((occupant) => occupant.guestId === guest.guestId))) return null;
  const draft = personDraftFromIdentity(representative);
  const number = documents && draft ? normalizeDocumentNumber(draft.documentNumber) : '';
  return {
    identityId: representative.id,
    guestId: guest.guestId,
    holder: booking.stayingGuest && booking.stayingGuest.guestId !== booking.booker.guestId ? 'staying' : 'booker',
    bookedName,
    declared: {
      fullName: representative.person.fullName.trim(),
      document:
        draft && number.length > DOCUMENT_TAIL
          ? { type: documentTypeOf(draft), tail: number.slice(-DOCUMENT_TAIL) }
          : null,
    },
    key: `${representative.id}:${guest.guestId}`,
  };
}

/** The answer given to [question], or none for a question it was not given to. */
export function sameGuestAnswer(
  question: SameGuestQuestion | null,
  given: { key: string; answer: SameGuestAnswer } | null,
): SameGuestAnswer | null {
  return question && given?.key === question.key ? given.answer : null;
}

/** The declared people of a room as the check-in sends them; a `same` answer names the booking's profile on its person. */
export function declaredCheckInPeople(
  people: readonly Pick<Identity, 'id'>[],
  question: SameGuestQuestion | null,
  answer: SameGuestAnswer | null,
): CheckInPerson[] {
  return people.map((person) => ({
    identityId: person.id,
    ...(question && answer === 'same' && person.id === question.identityId ? { guestId: question.guestId } : {}),
  }));
}
