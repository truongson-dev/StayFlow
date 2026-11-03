import { describe, expect, it } from 'vitest';
import { readCheckinAccommodation, readHotelCheckinLink } from './checkin-link';

const origin = 'https://guest.example.test';
describe('hotel QR entry links', () => {
  it('accepts the current origin and constructs only the canonical hotel route', () => {
    expect(readHotelCheckinLink(`${origin}/checkin?accommodation=dev-hotel-a`, { origin })).toEqual({
      accommodationId: 'dev-hotel-a',
      path: '/checkin?accommodation=dev-hotel-a',
    });
    expect(
      readHotelCheckinLink(`${origin}/guest/checkin/?accommodation=hotel_a`, { origin, basePath: '/guest' }),
    ).toEqual({
      accommodationId: 'hotel_a',
      path: '/guest/checkin?accommodation=hotel_a',
    });
  });
  it.each([
    'https://other.example.test/checkin?accommodation=hotel',
    'http://guest.example.test/checkin?accommodation=hotel',
    'https://guest.example.test:8443/checkin?accommodation=hotel',
    'https://user:password@guest.example.test/checkin?accommodation=hotel',
    `${origin}/checkin?accommodation=hotel#access_token=not-forwarded`,
    `${origin}/checkin?accommodation=hotel&access_token=not-forwarded`,
    `${origin}/checkin?accommodation=hotel&accommodation=another`,
    `${origin}/checkin?accommodation=hotel/unsafe`,
    `${origin}/checkin?accommodation=`,
    `${origin}/checkin?accommodation=${'a'.repeat(65)}`,
    `${origin}/checkin-other?accommodation=hotel`,
    `${origin}/guest/checkin?accommodation=hotel`,
    'javascript:alert(1)',
    '//guest.example.test/checkin?accommodation=hotel',
    '/checkin?accommodation=hotel',
    'not a URL',
  ])('refuses unsafe or unrelated navigation input: %s', (raw) => {
    expect(readHotelCheckinLink(raw, { origin })).toBeNull();
  });
  it('requires the configured base path rather than treating another entry as this hotel', () => {
    expect(readHotelCheckinLink(`${origin}/checkin?accommodation=hotel`, { origin, basePath: '/guest' })).toBeNull();
    expect(
      readHotelCheckinLink(`${origin}/guest/checkin?accommodation=hotel`, { origin, basePath: '/guest/' })?.path,
    ).toBe('/guest/checkin?accommodation=hotel');
  });
  it('keeps direct declaration accommodation parsing compatible', () => {
    expect(readCheckinAccommodation('?accommodation=dev-hotel-a')).toBe('dev-hotel-a');
    expect(readCheckinAccommodation('?accommodation=../other')).toBeNull();
  });
});
