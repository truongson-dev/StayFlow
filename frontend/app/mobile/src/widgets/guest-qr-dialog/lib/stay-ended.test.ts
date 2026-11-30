import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { guestQrStayEnded } from './stay-ended';

const http = (status: number, code?: string) =>
  new ApiRequestError({ kind: 'http', status, message: 'x', ...(code ? { code } : {}) });

it('closes the hand-over only when the stay has ended', () => {
  expect(guestQrStayEnded(http(409, 'RESERVATION_EXPIRED'))).toBe(true);
  expect(guestQrStayEnded(http(404, 'RESERVATION_NOT_FOUND'))).toBe(false);
  expect(guestQrStayEnded(http(403))).toBe(false);
  expect(guestQrStayEnded(new ApiRequestError({ kind: 'network', message: 'x' }))).toBe(false);
  expect(guestQrStayEnded(null)).toBe(false);
});
