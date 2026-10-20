import { stayPurposeSchema, type DeclaredIdentity, type Gender, type StayPurpose } from './checkin-group.schema';

/** Editable declaration of one person; blank strings mean "not given". */
export interface PersonDraft {
  fullName: string;
  /** ISO civil date `YYYY-MM-DD`. */
  dateOfBirth: string | null;
  gender: Gender | null;
  /** ISO 3166 alpha-2, e.g. `VN`. */
  nationality: string;
  /** The document chosen; a nationality that does not accept it falls back to its own default. */
  documentType: DocumentType;
  documentNumber: string;
  phone: string;
  email: string;
  address: string;
  relation: string;
  stayPurpose?: StayPurpose;
  stayPurposeDetail?: string;
}

/** Backend `PersonRules.document` types. */
export const vietnamDocumentTypes = [
  'cccd',
  'cmnd',
  'driving_license',
  'passport',
  'birth_certificate',
  'health_insurance',
  'personal_identifier_notice',
] as const;
export type DocumentType = (typeof vietnamDocumentTypes)[number];

export type PersonRole = 'REPRESENTATIVE' | 'MEMBER';
export type PersonDraftField = keyof PersonDraft;
/** Why a field is refused; the application owns the copy. */
export type PersonDraftIssue = 'required' | 'invalid' | 'too-long' | 'too-short';
export type PersonDraftIssues = Partial<Record<PersonDraftField, PersonDraftIssue>>;

/** The payload shape of the backend `PersonInput` (strict whitelist, no extra keys). */
export interface PersonPayload {
  fullName: string;
  dateOfBirth: string | null;
  documentType: string | null;
  documentNumber: string | null;
  phone: string | null;
  email: string | null;
  address: string;
  relation: string | null;
  gender: Gender | null;
  nationality: string | null;
  stayPurpose?: StayPurpose;
  stayPurposeDetail?: string | null;
}

/** Backend `PersonRules`: under 12 is a child for room capacity and pricing. */
export const CHILD_UNDER_AGE = 12;
/** Backend `PersonRules.DOCUMENT_REQUIRED_AGE`: current declaration policy allows an omitted document below 14. */
export const DOCUMENT_REQUIRED_AGE = 14;
const VIETNAM = 'VN';
const citizenNumber = /^(\d{9}|\d{12})$/;
const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Backend `GuestProfileRules.EMAIL`. */
const email = /^[\w.-]+@([\w-]+\.)+[\w-]{2,4}$/;

export function emptyPersonDraft(): PersonDraft {
  return {
    fullName: '',
    dateOfBirth: null,
    gender: null,
    nationality: VIETNAM,
    documentType: 'cccd',
    documentNumber: '',
    phone: '',
    email: '',
    address: '',
    relation: '',
  };
}

/** Rebuilds an editable draft from the decrypted server copy; null once the identity was purged. */
export function personDraftFromIdentity(
  identity: Omit<DeclaredIdentity, 'person'> & {
    person:
      | (Omit<NonNullable<DeclaredIdentity['person']>, 'stayPurpose' | 'stayPurposeDetail' | 'dateOfBirth'> & {
          dateOfBirth: string | null;
          stayPurpose?: string | null;
          stayPurposeDetail?: string | null;
        })
      | null;
  },
): PersonDraft | null {
  const person = identity.person;
  if (!person) return null;
  const purpose = stayPurposeSchema.safeParse(person.stayPurpose);
  return {
    fullName: person.fullName,
    dateOfBirth: person.dateOfBirth,
    gender: identity.gender,
    nationality: identity.nationality ?? '',
    documentType:
      documentTypesFor(identity.nationality ?? '').find((type) => type === person.documentType) ??
      documentTypesFor(identity.nationality ?? '')[0]!,
    documentNumber: person.documentNumber ?? '',
    phone: person.phone ?? '',
    email: person.email ?? '',
    address: person.address,
    relation: person.relation ?? '',
    ...(purpose.success ? { stayPurpose: purpose.data } : {}),
    ...(person.stayPurposeDetail != null ? { stayPurposeDetail: person.stayPurposeDetail } : {}),
  };
}

/** Internal declaration document codes; these are not government integration codes. */
export function documentTypesFor(nationality: string): DocumentType[] {
  return nationality.trim().toUpperCase() === VIETNAM ? [...vietnamDocumentTypes] : ['passport'];
}

/** The draft's chosen document when its nationality accepts it, else that nationality's default. */
export function documentTypeOf(draft: Pick<PersonDraft, 'nationality' | 'documentType'>): DocumentType {
  const accepted = documentTypesFor(draft.nationality);
  return accepted.includes(draft.documentType) ? draft.documentType : accepted[0]!;
}

/** Keep historical 9-digit CCCD records readable; new CMND has its own explicit type. */
export function validDocumentNumber(type: DocumentType, value: string): boolean {
  const number = normalizeDocumentNumber(value);
  if (type === 'cccd' || type === 'cmnd') return citizenNumber.test(number);
  if (type === 'personal_identifier_notice') return /^\d{12}$/.test(number);
  if (type === 'passport') return number.length >= 6 && number.length <= 32;
  // Other document generations have different serial formats; preserve their printed identifier.
  return number.length >= 1 && number.length <= 32 && !/\p{Cc}/u.test(number);
}

/** NFKC, upper case, no whitespace: the backend normalization of a document number. */
export function normalizeDocumentNumber(value: string) {
  return value.normalize('NFKC').toUpperCase().replace(/\s+/g, '');
}

const text = (value: string) => {
  const trimmed = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed : null;
};

/** Same product policy as PersonRules; this is not a government number/length constraint. */
export function stayPurposeDetailIssue(
  purpose: string | null | undefined,
  value: string | null | undefined,
  required = true,
): PersonDraftIssue | null {
  const detail = value == null ? null : text(value);
  if (purpose !== 'other') return detail ? 'invalid' : null;
  if (!detail) return required ? 'required' : null;
  if (detail.length > 500) return 'too-long';
  return /\p{Cc}/u.test(detail) ? 'invalid' : null;
}

export function personPayload(draft: PersonDraft): PersonPayload {
  const documentNumber = normalizeDocumentNumber(draft.documentNumber) || null;
  const nationality = text(draft.nationality)?.toUpperCase() ?? null;
  const phone = draft.phone.replace(/\s+/g, '');
  return {
    fullName: text(draft.fullName) ?? '',
    dateOfBirth: draft.dateOfBirth,
    documentType: documentNumber
      ? documentTypeOf({ nationality: nationality ?? '', documentType: draft.documentType })
      : null,
    documentNumber,
    phone: phone.length > 0 ? phone : null,
    email: text(draft.email)?.toLowerCase() ?? null,
    address: text(draft.address) ?? '',
    relation: text(draft.relation),
    gender: draft.gender,
    nationality,
    ...(draft.stayPurpose ? { stayPurpose: draft.stayPurpose } : {}),
    ...(draft.stayPurposeDetail !== undefined ? { stayPurposeDetail: text(draft.stayPurposeDetail) } : {}),
  };
}

/** Whole years between two ISO civil dates, or null when either is malformed. */
export function ageOn(dateOfBirth: string, today: string): number | null {
  const birth = isoDate.exec(dateOfBirth);
  const now = isoDate.exec(today);
  if (!birth || !now) return null;
  for (const value of [dateOfBirth, today]) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  }
  const [by, bm, bd] = [Number(birth[1]), Number(birth[2]), Number(birth[3])];
  const [ty, tm, td] = [Number(now[1]), Number(now[2]), Number(now[3])];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/**
 * The backend `PersonRules` checks, run before sending so the guest sees the field at once. The backend stays the
 * authority: `today` here is the device day, while the backend uses the accommodation's time zone.
 */
export function validatePersonDraft(draft: PersonDraft, _role: PersonRole, today: string): PersonDraftIssues {
  const issues: PersonDraftIssues = {};
  const payload = personPayload(draft);
  if (!payload.fullName) issues.fullName = 'required';
  else if (payload.fullName.length < 2 || payload.fullName.length > 120 || /\d/.test(payload.fullName))
    issues.fullName = 'invalid';

  // CI-04: a guest under 14 may give no document, though only one under 12 is priced as a child.
  let documentOptional = false;
  if (!draft.dateOfBirth) issues.dateOfBirth = 'required';
  else {
    const age = ageOn(draft.dateOfBirth, today);
    if (age === null || draft.dateOfBirth > today || Number(draft.dateOfBirth.slice(0, 4)) < 1900)
      issues.dateOfBirth = 'invalid';
    else documentOptional = age < DOCUMENT_REQUIRED_AGE;
  }

  if (payload.nationality && !/^[A-Z]{2}$/.test(payload.nationality)) issues.nationality = 'invalid';
  if (!payload.documentNumber) {
    if (!documentOptional) issues.documentNumber = 'required';
  } else {
    if (!payload.nationality) issues.nationality ??= 'required';
    const valid = validDocumentNumber(documentTypeOf(draft), payload.documentNumber);
    if (!valid) issues.documentNumber = 'invalid';
  }

  if (!payload.address) issues.address = 'required';
  else if (payload.address.length < 5) issues.address = 'too-short';
  else if (payload.address.length > 300) issues.address = 'too-long';
  if (payload.relation && payload.relation.length > 60) issues.relation = 'too-long';
  if (payload.phone && payload.phone.length > 20) issues.phone = 'too-long';
  if (payload.email && (payload.email.length > 254 || !email.test(payload.email))) issues.email = 'invalid';
  if (draft.stayPurposeDetail !== undefined) {
    const issue = stayPurposeDetailIssue(draft.stayPurpose, draft.stayPurposeDetail);
    if (issue) issues.stayPurposeDetail = issue;
  }
  return issues;
}
