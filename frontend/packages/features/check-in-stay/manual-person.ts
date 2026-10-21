import {
  DOCUMENT_REQUIRED_AGE,
  ageOn as wholeYears,
  stayPurposeDetailIssue,
  documentTypeOf,
  documentTypesFor,
  normalizeDocumentNumber,
  validDocumentNumber,
  type DocumentType,
  type Gender,
  currentStayPurposes,
  type StayPurpose,
} from '@repo/entities/checkin-group';
import type { CheckInPerson } from './index';

/**
 * Guest person rules (backend PersonRules): a child is under 12 (prices and capacity); an identity document is
 * required from 14 by the current declaration policy, so a 12- or 13-year-old is an adult who may give none.
 */
export const CHILD_AGE = 12;
/** Bounds shared by the rule and all desk date controls. */
export const birthDateBounds = (today: string) => ({ min: '1900-01-01', max: today });
/** A room takes at most this many occupants (backend `PersonRules`). */
export const MAX_OCCUPANTS = 20;
export const DOCUMENT_AGE = DOCUMENT_REQUIRED_AGE;

/** The guest profile a person was filled from, with the name it holds: the stay reuses that profile while the name stays. */
export interface BookedProfile {
  guestId: string;
  fullName: string;
}

export interface ManualPerson {
  fullName: string;
  dateOfBirth: string;
  gender: '' | Gender;
  nationality: string;
  /** A Vietnamese citizen may present a passport; other nationalities fall back to one (CI-03). */
  documentType: DocumentType;
  documentNumber: string;
  phone: string;
  address: string;
  stayPurpose: '' | StayPurpose;
  stayPurposeDetail: string;
  /** Set when the person comes from a booking's guest profile; never typed. Absent for a new guest. */
  profile?: BookedProfile;
}
export const emptyPerson = (): ManualPerson => ({
  fullName: '',
  dateOfBirth: '',
  gender: '',
  nationality: 'VN',
  documentType: 'cccd',
  documentNumber: '',
  phone: '',
  address: '',
  stayPurpose: '',
  stayPurposeDetail: '',
});

/**
 * Whether anything was typed or picked beyond [opening] (an empty person by default: Việt Nam, CCCD), i.e. the draft is
 * unsaved. A person filled from a booking opens with that booking's data, which leaving does not lose.
 */
export function personStarted(person: ManualPerson, opening: ManualPerson = emptyPerson()): boolean {
  return (
    (Object.keys(emptyPerson()) as (keyof ManualPerson)[]).some((key) => person[key] !== opening[key]) ||
    person.profile?.guestId !== opening.profile?.guestId
  );
}

export type Occupant =
  | { key: string; kind: 'identity'; identityId: string; name: string; ageGroup: 'ADULT' | 'CHILD'; age: number | null }
  | { key: string; kind: 'manual'; person: ManualPerson; ageGroup: 'ADULT' | 'CHILD'; age: number | null };

/** Whole years between an ISO birth date and the hotel's business date; null for a date outside the desk bounds. */
export function ageOn(dateOfBirth: string, today: string): number | null {
  const { min, max } = birthDateBounds(today);
  return dateOfBirth < min || dateOfBirth > max ? null : wholeYears(dateOfBirth, today);
}

/** The backend derives the age group from the birth date and refuses a contradicting one (CI-02). */
export const ageGroupFor = (age: number | null): 'ADULT' | 'CHILD' =>
  age !== null && age < CHILD_AGE ? 'CHILD' : 'ADULT';

/** An identity document is required from [DOCUMENT_AGE]; until the birth date is known it is asked of everyone. */
export const documentRequiredAt = (age: number | null): boolean => age === null || age >= DOCUMENT_AGE;

/** The person's nationality changed: the accepted document types follow it, so the old pick and number are dropped. */
export function withNationality(person: ManualPerson, nationality: string): ManualPerson {
  return { ...person, nationality, documentType: documentTypesFor(nationality)[0]!, documentNumber: '' };
}

/** The occupant a person typed at the desk becomes; the age group follows the birth date (CI-02). */
export function manualOccupant(key: string, person: ManualPerson, today: string): Occupant {
  const age = ageOn(person.dateOfBirth, today);
  return { key, kind: 'manual', person, ageGroup: ageGroupFor(age), age };
}

export type PersonProblem =
  | 'name'
  | 'birth'
  | 'address'
  | 'nationality'
  | 'document'
  | 'document-format'
  | 'purpose'
  | 'purpose-detail'
  | 'gender';

/** Mirrors the backend rules so reception sees the problem before submitting; the backend stays authoritative. */
export function personProblems(person: ManualPerson, today: string): PersonProblem[] {
  const problems: PersonProblem[] = [];
  const name = person.fullName.trim();
  if (name.length < 2 || name.length > 120 || /\d/.test(name)) problems.push('name');
  const age = ageOn(person.dateOfBirth, today);
  if (age === null) problems.push('birth');
  const address = person.address.trim();
  if (address.length < 5 || address.length > 300) problems.push('address');
  if (!(currentStayPurposes as readonly string[]).includes(person.stayPurpose)) problems.push('purpose');
  if (person.stayPurpose === 'other' && stayPurposeDetailIssue(person.stayPurpose, person.stayPurposeDetail))
    problems.push('purpose-detail');
  if (!person.gender) problems.push('gender');
  const document = normalizeDocumentNumber(person.documentNumber);
  const documentRequired = documentRequiredAt(age);
  if (!/^[A-Za-z]{2}$/.test(person.nationality.trim()) && (documentRequired || document)) problems.push('nationality');
  if (documentRequired && !document) problems.push('document');
  if (document) {
    if (!validDocumentNumber(documentTypeOf(person), document)) problems.push('document-format');
  }
  return problems;
}

/** No name matching: the booking's profile is kept only while the name still is the one it holds. */
const sameProfile = (person: ManualPerson): person is ManualPerson & { profile: BookedProfile } =>
  !!person.profile && person.fullName.trim() === person.profile.fullName.trim();

export function toCheckInPerson(occupant: Occupant): CheckInPerson {
  if (occupant.kind === 'identity') return { identityId: occupant.identityId };
  const { person } = occupant;
  const document = normalizeDocumentNumber(person.documentNumber);
  const nationality = person.nationality.trim().toUpperCase();
  return {
    fullName: person.fullName.trim(),
    dateOfBirth: person.dateOfBirth,
    ageGroup: occupant.ageGroup,
    address: person.address.trim(),
    stayPurpose: person.stayPurpose || undefined,
    ...(person.stayPurpose === 'other' ? { stayPurposeDetail: person.stayPurposeDetail.trim() } : {}),
    ...(person.gender ? { gender: person.gender } : {}),
    ...(nationality ? { nationality } : {}),
    ...(document ? { documentNumber: document, documentType: documentTypeOf({ ...person, nationality }) } : {}),
    ...(person.phone.trim() ? { phone: person.phone.trim() } : {}),
    ...(sameProfile(person) ? { guestId: person.profile.guestId } : {}),
  };
}

/** Room-type limits per age group (contract 03 §3 capacity); null when the room type is unknown. */
export function capacityProblem(
  occupants: readonly Occupant[],
  limits: { maxAdult: number; maxChildren: number } | null,
): { adults: number; children: number; overAdults: boolean; overChildren: boolean } {
  const adults = occupants.filter((occupant) => occupant.ageGroup === 'ADULT').length;
  const children = occupants.length - adults;
  return {
    adults,
    children,
    overAdults: limits !== null && adults > limits.maxAdult,
    overChildren: limits !== null && children > limits.maxChildren,
  };
}

/** The server applies the same constraints again under its room lock. */
export function checkInSelection(
  occupants: readonly Occupant[],
  limits: { maxAdult: number; maxChildren: number } | null,
) {
  const capacity = capacityProblem(occupants, limits);
  const first = occupants[0];
  const representativeProblem = !!first && first.age === null;
  const overCapacity = occupants.length > MAX_OCCUPANTS || capacity.overAdults || capacity.overChildren;
  return {
    ...capacity,
    representativeProblem,
    overCapacity,
    ready: occupants.length > 0 && !representativeProblem && !overCapacity,
  };
}
