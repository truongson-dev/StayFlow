import { expect, it, vi } from 'vitest';
import { createGuestOrderCase } from './guest-order-case';

const processCase = { caseId: 'C' };

it('starts on cart interaction and shares that case with edits, tab returns and order retries', async () => {
  const start = vi.fn(async () => processCase);
  const cart = createGuestOrderCase(start);
  const first = cart.begin();
  expect(cart.begin()).toBe(first);
  expect(await first).toEqual(processCase);
  expect(await cart.begin()).toEqual(processCase);
  expect(start).toHaveBeenCalledOnce();
  cart.complete();
  await cart.begin();
  expect(start).toHaveBeenCalledTimes(2);
});

it('retries a failed case opening instead of leaving the cart permanently broken', async () => {
  const start = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(processCase);
  const cart = createGuestOrderCase(start);
  await expect(cart.begin()).rejects.toThrow('offline');
  expect(await cart.begin()).toEqual(processCase);
  expect(start).toHaveBeenCalledTimes(2);
});

it('opens a fresh case for a cart left beyond the backend entry window', async () => {
  let clock = 0;
  const start = vi.fn(async () => processCase);
  const cart = createGuestOrderCase(start, () => clock);
  await cart.begin();
  clock = 30 * 60 * 1000;
  await cart.begin();
  expect(start).toHaveBeenCalledTimes(2);
});
