import { expect, it } from 'vitest';
import {
  applyScannedPerson,
  emptyDeclarationParty,
  partyPeople,
  removePartyMember,
  savePartyPerson,
  findPartyDuplicate,
  type DeclarationParty,
  type PartyTarget,
} from './party-draft';
import { emptyPersonDraft, type PersonDraft } from '@repo/entities/checkin-group';

const today = '2026-10-08';
function person(documentNumber: string, fullName = 'Nguyễn An'): PersonDraft {
  return { ...emptyPersonDraft(), fullName, dateOfBirth: '1990-01-25', address: 'Đà Nẵng', documentNumber };
}
function save(party: DeclarationParty, target: PartyTarget, input: PersonDraft) {
  const result = savePartyPerson(party, target, input, today);
  if (!result.ok) throw new Error(`Unexpected ${result.reason}`);
  return result.party;
}
function fixture() {
  return save(emptyDeclarationParty(), 'representative', person('079190000001'));
}

it('keeps stable member identities through removal, append and edits', () => {
  let party = save(fixture(), 'new', person('079190000002', 'Trần Bình'));
  party = save(party, 'new', person('079190000003', 'Lê Chi'));
  party = removePartyMember(party, 'companion-1');
  party = save(party, 'new', person('079190000004', 'Võ Dũng'));
  expect(party.members.map((member) => member.id)).toEqual(['companion-2', 'companion-3']);
  party = save(party, { memberId: 'companion-2' }, { ...party.members[0]!.person, phone: '0901234567' });
  expect(partyPeople(party).members.map((member) => member.fullName)).toEqual(['Lê Chi', 'Võ Dũng']);
  expect(party.members[1]!.person.phone).toBe('');
});
it('refuses a stale edit instead of changing another person or appending a duplicate', () => {
  const party = fixture();
  expect(savePartyPerson(party, { memberId: 'missing' }, person('079190000002'), today)).toEqual({
    ok: false,
    reason: 'missing',
  });
  expect(party.members).toHaveLength(0);
});
it('points duplicate scans to the existing representative and companion before submission', () => {
  const party = save(fixture(), 'new', person('079190000002', 'Trần Bình'));
  expect(savePartyPerson(party, 'new', person('079 190 000 001'), today)).toMatchObject({
    ok: false,
    reason: 'duplicate',
    target: 'representative',
  });
  expect(savePartyPerson(party, 'new', person('079190000002'), today)).toMatchObject({
    ok: false,
    reason: 'duplicate',
    target: { memberId: 'companion-1' },
  });
  expect(savePartyPerson(party, { memberId: 'companion-1' }, party.members[0]!.person, today).ok).toBe(true);
});
it('recognizes an already declared scan before accepting changed or incomplete personal data', () => {
  const party = save(fixture(), 'new', person('079190000002', 'Trần Bình'));
  const previous = person('079190000003', 'Lê Chi');
  const before = JSON.stringify({ party, previous });
  const incoming = applyScannedPerson(previous, {
    fullName: 'VÕ DŨNG',
    dateOfBirth: '1985-02-02',
    gender: null,
    nationality: 'VN',
    documentType: 'cccd',
    documentNumber: '079 190 000 002',
    address: '',
  });
  expect(findPartyDuplicate(party, 'new', incoming)).toEqual({
    ok: false,
    reason: 'duplicate',
    target: { memberId: 'companion-1' },
    name: 'Trần Bình',
  });
  expect(JSON.stringify({ party, previous })).toBe(before);
  expect(party.members).toHaveLength(1);
});
it('keeps an explicit existing-person rescan separate from scanning a different declared person', () => {
  const party = save(fixture(), 'new', person('079190000002', 'Trần Bình'));
  expect(findPartyDuplicate(party, { memberId: 'companion-1' }, party.members[0]!.person)).toBeNull();
  expect(findPartyDuplicate(party, { memberId: 'companion-1' }, party.representative)).toMatchObject({
    target: 'representative',
    name: 'Nguyễn An',
  });
  expect(findPartyDuplicate(party, 'new', person('079190000003'))).toBeNull();
});
it('uses the backend type-and-number key across passport nationalities', () => {
  const foreign = { ...person('AB123456', 'Kim An'), documentType: 'passport' as const, nationality: 'KR' };
  const party = save(fixture(), 'new', foreign);
  expect(savePartyPerson(party, 'new', { ...foreign, nationality: 'US' }, today)).toMatchObject({
    ok: false,
    reason: 'duplicate',
  });
});
it('keeps documentless children distinct and allows a child representative', () => {
  const child = { ...person('', 'Nguyễn Bé'), dateOfBirth: '2020-01-25', relation: 'Con' };
  let party = save(fixture(), 'new', child);
  party = save(party, 'new', child);
  expect(party.members).toHaveLength(2);
  expect(savePartyPerson(party, 'representative', child, today)).toMatchObject({
    ok: true,
  });
  expect(party.representative.fullName).toBe('Nguyễn An');
});
it('allows editing at the 50-companion limit while refusing a 51st companion', () => {
  let party = fixture();
  for (let i = 0; i < 50; ++i) party = save(party, 'new', person(String(79190000002 + i).padStart(12, '0')));
  expect(savePartyPerson(party, 'new', person('079190000099'), today)).toEqual({ ok: false, reason: 'limit' });
  expect(savePartyPerson(party, { memberId: 'companion-1' }, party.members[0]!.person, today).ok).toBe(true);
  expect(partyPeople(party).members).toHaveLength(50);
});
it('isolates saved rows from later mutation of the editor input', () => {
  const input = person('079190000002');
  const party = save(fixture(), 'new', input);
  input.fullName = 'Changed editor';
  expect(party.members[0]!.person.fullName).toBe('Nguyễn An');
});
it('clears contacts on a different scanned identity but preserves them when rescanning the same document', () => {
  const previous = { ...person('079190000001'), phone: '0901234567', email: 'demo@example.test', relation: 'Bạn' };
  const scanned = {
    fullName: 'TRẦN BÌNH',
    dateOfBirth: '1990-02-01',
    gender: null,
    nationality: 'VN',
    documentType: 'cccd' as const,
    documentNumber: '079190000002',
    address: 'Hà Nội',
  };
  expect(applyScannedPerson(previous, scanned)).toMatchObject({
    phone: '',
    email: '',
    relation: '',
    fullName: 'TRẦN BÌNH',
  });
  expect(applyScannedPerson(previous, { ...scanned, documentNumber: previous.documentNumber })).toMatchObject({
    phone: previous.phone,
    email: previous.email,
    relation: previous.relation,
  });
});
