import type { CitizenQrPerson } from './citizen-qr';
import {
  emptyPersonDraft,
  personPayload,
  validatePersonDraft,
  type PersonDraft,
  type PersonDraftIssues,
} from '@repo/entities/checkin-group';

export interface PartyMember {
  id: string;
  person: PersonDraft;
}
export interface DeclarationParty {
  representative: PersonDraft;
  members: readonly PartyMember[];
  nextId: number;
}
export type PartyTarget = 'representative' | 'new' | { memberId: string };
export type PartySave =
  | { ok: true; party: DeclarationParty }
  | { ok: false; reason: 'invalid'; issues: PersonDraftIssues }
  | { ok: false; reason: 'duplicate'; target: Exclude<PartyTarget, 'new'>; name: string }
  | { ok: false; reason: 'limit' | 'missing' };

export function emptyDeclarationParty(): DeclarationParty {
  return { representative: emptyPersonDraft(), members: [], nextId: 1 };
}

/** Same document key as backend Person.documentKey; documentless children stay distinct. */
function documentKey(person: PersonDraft) {
  const payload = personPayload(person);
  return payload.documentNumber ? JSON.stringify([payload.documentType, payload.documentNumber]) : null;
}

/** Rescanning another person must not copy the previous person's contacts or relationship. */
export function applyScannedPerson(previous: PersonDraft, scanned: CitizenQrPerson): PersonDraft {
  const incoming = { ...emptyPersonDraft(), ...scanned };
  return documentKey(previous) && documentKey(previous) === documentKey(incoming)
    ? { ...previous, ...scanned }
    : incoming;
}

/** Resolve a document before accepting scanner data; the caller decides whether to open the saved person. */
export function findPartyDuplicate(
  party: DeclarationParty,
  target: PartyTarget,
  person: PersonDraft,
): Extract<PartySave, { reason: 'duplicate' }> | null {
  const key = documentKey(person);
  if (!key) return null;
  if (target !== 'representative' && documentKey(party.representative) === key)
    return { ok: false, reason: 'duplicate', target: 'representative', name: party.representative.fullName };
  const existing = party.members.find(
    (member) => (typeof target !== 'object' || target.memberId !== member.id) && documentKey(member.person) === key,
  );
  return existing
    ? { ok: false, reason: 'duplicate', target: { memberId: existing.id }, name: existing.person.fullName }
    : null;
}

export function savePartyPerson(
  party: DeclarationParty,
  target: PartyTarget,
  person: PersonDraft,
  today: string,
): PartySave {
  if (typeof target === 'object' && !party.members.some((member) => member.id === target.memberId))
    return { ok: false, reason: 'missing' };
  const duplicate = findPartyDuplicate(party, target, person);
  if (duplicate) return duplicate;
  const issues = validatePersonDraft(person, target === 'representative' ? 'REPRESENTATIVE' : 'MEMBER', today);
  if (Object.keys(issues).length) return { ok: false, reason: 'invalid', issues };
  const saved = { ...person };
  if (target === 'representative') return { ok: true, party: { ...party, representative: saved } };
  if (target === 'new') {
    if (party.members.length >= 50) return { ok: false, reason: 'limit' };
    return {
      ok: true,
      party: {
        ...party,
        nextId: party.nextId + 1,
        members: [...party.members, { id: `companion-${party.nextId}`, person: saved }],
      },
    };
  }
  return {
    ok: true,
    party: {
      ...party,
      members: party.members.map((member) => (member.id === target.memberId ? { ...member, person: saved } : member)),
    },
  };
}

export function removePartyMember(party: DeclarationParty, memberId: string): DeclarationParty {
  return { ...party, members: party.members.filter((member) => member.id !== memberId) };
}

export function partyPeople(party: DeclarationParty) {
  return { representative: party.representative, members: party.members.map((member) => member.person) };
}
