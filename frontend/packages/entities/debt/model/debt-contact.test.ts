import { expect, it } from 'vitest';
import { createContactInput, debtContactDraft, debtContactLine, noDebtContact } from './debt-contact';

const base = { contactName: null, contactPhone: null, contactEmail: null };

it('sends only the contact parts that were typed', () => {
  const draft = { contactName: ' Chị Lan ', contactPhone: '   ', contactEmail: 'ketoan@abc.vn' };
  expect(createContactInput(draft)).toEqual({ contactName: ' Chị Lan ', contactEmail: 'ketoan@abc.vn' });
  expect(createContactInput(noDebtContact)).toEqual({});
});

it('turns a stored contact into a draft, an absent part into blank', () => {
  expect(debtContactDraft({ ...base, contactPhone: '0905123456' })).toEqual({
    ...noDebtContact,
    contactPhone: '0905123456',
  });
});

it('says whom to call: the person and phone, else the email, else nothing', () => {
  expect(debtContactLine(base)).toBeNull();
  expect(debtContactLine({ ...base, contactName: 'Chị Lan', contactPhone: '0905123456' })).toBe(
    'Chị Lan · 0905 123 456',
  );
  expect(debtContactLine({ ...base, contactName: 'Chị Lan', contactEmail: 'ketoan@abc.vn' })).toBe('Chị Lan');
  expect(debtContactLine({ ...base, contactPhone: '0905 123 456', contactEmail: 'ketoan@abc.vn' })).toBe(
    '0905 123 456',
  );
  expect(debtContactLine({ ...base, contactEmail: 'ketoan@abc.vn' })).toBe('ketoan@abc.vn');
  expect(debtContactLine({ ...base, contactPhone: 'ext. 12' })).toBe('ext. 12');
});
