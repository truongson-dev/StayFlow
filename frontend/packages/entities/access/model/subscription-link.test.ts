import { expect, it } from 'vitest';
import { ownerSubscriptionUrl } from './subscription-link';

it.each([
  ['https://room.diid.vn/console', 'https://room.diid.vn', '/console/owner/subscriptions'],
  [
    'https://service-server.shrew-krait.ts.net:14003/console',
    'https://service-server.shrew-krait.ts.net:14003',
    '/console/owner/subscriptions',
  ],
  ['http://localhost:3010', 'http://localhost:3010', '/owner/subscriptions'],
  ['https://qa.test/custom/path/', 'https://qa.test', '/custom/path/owner/subscriptions'],
])('keeps the configured Console origin and base path %s', (base, origin, path) => {
  const url = new URL(ownerSubscriptionUrl(base, 'hotel /?&#한'));
  expect(url.origin).toBe(origin);
  expect(url.pathname).toBe(path);
  expect(url.searchParams.get('accommodationId')).toBe('hotel /?&#한');
  expect(url.hash).toBe('');
});

it.each(['', 'not-a-url'])('does not fall back when the Console base is invalid: %s', (base) => {
  expect(() => ownerSubscriptionUrl(base, 'hotel')).toThrow();
});
