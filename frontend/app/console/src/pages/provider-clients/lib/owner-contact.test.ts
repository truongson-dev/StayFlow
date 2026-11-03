import { expect, it } from 'vitest';
import { ownerName, ownerOptions, ownerSearchText } from './owner-contact';

const lam = { ownerId: 'owner-1', owner: { name: 'Mộc Lam', email: 'lam@example.test', phone: null, active: true } };
const an = {
  ownerId: 'owner-2',
  owner: { name: 'An Nhiên', email: 'an@example.test', phone: '0901234567', active: true },
};

it('names an Owner by the registered name without exposing a raw id', () => {
  expect(ownerName(lam)).toBe('Mộc Lam');
  // A row without the contact shows a dash: never the raw id, never an invented name.
  expect(ownerName({ ownerId: 'owner-3', owner: null })).toBe('—');
});

it('searches and offers each Owner once, by name', () => {
  expect(ownerSearchText(an)).toContain('0901234567');
  expect(ownerSearchText(an)).toContain('An Nhiên');
  expect(ownerOptions([lam, an, { ...lam }])).toEqual([
    { value: 'owner-2', label: 'An Nhiên · an@example.test' },
    { value: 'owner-1', label: 'Mộc Lam · lam@example.test' },
  ]);
});
