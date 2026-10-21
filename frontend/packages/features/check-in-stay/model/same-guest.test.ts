import { describe, expect, it } from 'vitest';
import type { BookingDetail } from '@repo/entities/booking';
import type { Identity } from '@repo/entities/guest';
import { checkInPersonSchema } from './check-in-person.schema';
import { declaredCheckInPeople, sameGuestAnswer, sameGuestQuestion } from './same-guest';

const booker = { guestId: 'g-booker', fullName: 'Nguyễn Văn Nam', phone: '0901234567', erased: false };
const staying = { guestId: 'g-staying', fullName: 'Trần Thị Mai', phone: null, erased: false };
const waiting = [{ occupants: [] }, { occupants: [] }] as unknown as BookingDetail['rooms'];
const seated = (guestId: string | null) =>
  [{ occupants: [{ guestId }] }, { occupants: [] }] as unknown as BookingDetail['rooms'];

const identity = (id: string, over: Partial<Identity> = {}): Identity => ({
  id,
  guestId: null,
  checkinGroupId: 'group',
  bookingId: null,
  reservationId: null,
  role: 'REPRESENTATIVE',
  ageGroup: 'ADULT',
  gender: null,
  birthYear: 1990,
  nationality: 'VN',
  purged: false,
  anonymised: false,
  purgeAfter: null,
  person: {
    fullName: ' Nguyễn Văn Nam ',
    dateOfBirth: '1990-01-01',
    documentType: 'cccd',
    documentNumber: '001190120123',
    phone: null,
    email: null,
    address: '12 Lê Lợi, Đà Nẵng',
    relation: null,
  },
  ...over,
});
const member = identity('member', { role: 'MEMBER' });
const representative = identity('representative');

describe('sameGuestQuestion', () => {
  it('asks about the declared representative against the booker', () => {
    expect(sameGuestQuestion({ booker, rooms: waiting }, [member, representative], true)).toEqual({
      identityId: 'representative',
      guestId: 'g-booker',
      holder: 'booker',
      bookedName: 'Nguyễn Văn Nam',
      declared: { fullName: 'Nguyễn Văn Nam', document: { type: 'cccd', tail: '0123' } },
      key: 'representative:g-booker',
    });
  });

  it('compares with the staying guest of a booking made for someone else', () => {
    expect(sameGuestQuestion({ booker, stayingGuest: staying, rooms: waiting }, [representative], true)).toMatchObject({
      guestId: 'g-staying',
      holder: 'staying',
      bookedName: 'Trần Thị Mai',
    });
  });

  it('treats a staying guest who is the booker as the booker', () => {
    expect(sameGuestQuestion({ booker, stayingGuest: booker, rooms: waiting }, [representative], true)).toMatchObject({
      holder: 'booker',
    });
  });

  it('shows the name alone to a reader who may not see identities, and never a whole short number', () => {
    expect(sameGuestQuestion({ booker, rooms: waiting }, [representative], false)?.declared.document).toBeNull();
    const short = identity('representative', { person: { ...representative.person!, documentNumber: '1234' } });
    expect(sameGuestQuestion({ booker, rooms: waiting }, [short], true)?.declared.document).toBeNull();
    const none = identity('representative', { person: { ...representative.person!, documentNumber: null } });
    expect(sameGuestQuestion({ booker, rooms: waiting }, [none], true)?.declared.document).toBeNull();
  });

  it('is not asked about members, only the representative', () => {
    expect(sameGuestQuestion({ booker, rooms: waiting }, [member], true)).toBeNull();
  });

  it('is not asked when it cannot apply', () => {
    const base = { booker, rooms: waiting };
    expect(sameGuestQuestion(undefined, [representative], true)).toBeNull();
    expect(sameGuestQuestion(base, [identity('representative', { guestId: 'g-other' })], true)).toBeNull();
    expect(sameGuestQuestion(base, [identity('representative', { purged: true })], true)).toBeNull();
    expect(sameGuestQuestion(base, [identity('representative', { person: null })], true)).toBeNull();
    expect(sameGuestQuestion({ ...base, booker: { ...booker, fullName: null } }, [representative], true)).toBeNull();
    expect(sameGuestQuestion({ ...base, booker: { ...booker, fullName: '  ' } }, [representative], true)).toBeNull();
    expect(sameGuestQuestion({ booker, rooms: seated('g-booker') }, [representative], true)).toBeNull();
  });

  it('is still asked when someone else already sits in the booking', () => {
    expect(sameGuestQuestion({ booker, rooms: seated('g-someone') }, [representative], true)).not.toBeNull();
    expect(sameGuestQuestion({ booker, rooms: seated(null) }, [representative], true)).not.toBeNull();
  });
});

describe('sameGuestAnswer', () => {
  const question = sameGuestQuestion({ booker, rooms: waiting }, [representative], true);
  it('reads the answer given to this question only', () => {
    expect(sameGuestAnswer(question, { key: 'representative:g-booker', answer: 'same' })).toBe('same');
    expect(sameGuestAnswer(question, { key: 'representative:g-staying', answer: 'same' })).toBeNull();
    expect(sameGuestAnswer(question, null)).toBeNull();
    expect(sameGuestAnswer(null, { key: 'representative:g-booker', answer: 'same' })).toBeNull();
  });
});

describe('declaredCheckInPeople', () => {
  const question = sameGuestQuestion({ booker, rooms: waiting }, [representative], true);
  const people = [member, representative];
  it('names the booking profile on the representative alone when the desk said it is the same person', () => {
    expect(declaredCheckInPeople(people, question, 'same')).toEqual([
      { identityId: 'member' },
      { identityId: 'representative', guestId: 'g-booker' },
    ]);
  });
  it('sends bare identities for another person or an unanswered question', () => {
    const bare = [{ identityId: 'member' }, { identityId: 'representative' }];
    expect(declaredCheckInPeople(people, question, 'other')).toEqual(bare);
    expect(declaredCheckInPeople(people, question, null)).toEqual(bare);
    expect(declaredCheckInPeople(people, null, 'same')).toEqual(bare);
  });
  it('is accepted by the check-in contract', () => {
    for (const person of declaredCheckInPeople(people, question, 'same')) {
      expect(checkInPersonSchema.safeParse(person).success).toBe(true);
    }
  });
});
