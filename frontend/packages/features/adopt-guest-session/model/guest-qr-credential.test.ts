import { describe, expect, it } from 'vitest';
import { guestCredentialFromQr } from '../index';
const token = (claims: unknown) => `e30.${btoa(JSON.stringify(claims)).replace(/=/g, '')}.c2ln`;
describe('guest QR candidate parsing', () => {
  it('reads the backend fragment without trusting its identity', () => {
    const accessToken = token({ sub: 'reservation', subject_type: 'GUEST', exp: 1893456000 });
    expect(guestCredentialFromQr(`https://guest.example/#access_token=${accessToken}`)).toEqual({
      accessToken,
      reservationId: 'reservation',
      expiresAt: '2030-01-01T00:00:00.000Z',
    });
  });
  it.each([
    '',
    'secret',
    'e30.e30.c2ln',
    token({ sub: 'r', subject_type: 'GUEST', exp: Infinity }),
    token({ sub: 'r', subject_type: 'STAFF', exp: 1893456000 }),
    token({ sub: 'r', exp: 1893456000 }),
    '#q=abcdefghijklmnopqrstuv',
    '#access_token=one&access_token=two',
    '#access_token=one&q=abcdefghijklmnopqrstuv',
  ])('rejects malformed input without echoing credentials', (input) => {
    expect(() => guestCredentialFromQr(input)).toThrow('Invalid guest QR credential');
  });
});
