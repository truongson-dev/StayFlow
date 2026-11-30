import { expect, it } from 'vitest';
import { clientFieldErrors } from './field-errors';

const accommodation = { name: 'Sông Hàn', code: 'SH', type: 'HOTEL' };

it('accepts a hotel with a new owner or an existing one', () => {
  expect(
    clientFieldErrors({
      accommodation,
      customer: { name: 'Nguyễn An', email: 'an@example.com', phone: null, password: 'abc123' },
    }),
  ).toEqual({});
  expect(clientFieldErrors({ accommodation, ownerId: 'owner' })).toEqual({});
});

it('holds the owner email to the sign-in email rule, not only to a loose address pattern', () => {
  const owner = (email: string) =>
    clientFieldErrors({
      accommodation,
      customer: { name: 'Nguyễn An', email, phone: null, password: 'abc123' },
    }).ownerEmail;
  for (const email of ['an@example.123', 'an@example.c', 'an@example', 'an@-example.com']) {
    expect(owner(email), email).toEqual({ key: 'Nhập email đăng nhập đúng định dạng.' });
  }
  expect(owner('an@example.xn--p1ai')).toBeUndefined();
});

it('puts each schema issue on the wizard field that shows it, in order', () => {
  const errors = clientFieldErrors({
    accommodation: { name: '', code: '', type: '' },
    customer: { name: '', email: 'nope', phone: '1'.repeat(51), password: '1' },
  });
  expect(Object.keys(errors).sort()).toEqual(
    ['name', 'code', 'type', 'ownerName', 'ownerEmail', 'ownerPhone', 'ownerPassword'].sort(),
  );
  expect(errors.ownerEmail).toEqual({ key: 'Nhập email đăng nhập đúng định dạng.' });
  expect(clientFieldErrors({ accommodation, ownerId: ' ' })).toEqual({
    ownerId: { key: 'Chọn chủ khách sạn hiện có.' },
  });
});
