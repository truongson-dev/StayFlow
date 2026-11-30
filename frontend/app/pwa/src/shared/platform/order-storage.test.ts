import { afterEach, expect, it, vi } from 'vitest';
import { guestOrderStorage } from './order-storage';

afterEach(() => vi.unstubAllGlobals());
it('round trips pending order data in session storage only', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  await guestOrderStorage.set('pending', 'body');
  expect(await guestOrderStorage.get('pending')).toBe('body');
  await guestOrderStorage.remove('pending');
  expect(await guestOrderStorage.get('pending')).toBeNull();
});
it('rejects silent or blocked writes rather than submitting without a durable key', async () => {
  vi.stubGlobal('sessionStorage', { setItem: vi.fn(), getItem: () => null });
  await expect(guestOrderStorage.set('pending', 'body')).rejects.toThrow();
  vi.stubGlobal('sessionStorage', {
    setItem: () => {
      throw new Error('blocked');
    },
  });
  await expect(guestOrderStorage.set('pending', 'body')).rejects.toThrow('blocked');
});
it('does not claim cleanup succeeded if the browser retained the old intent', async () => {
  vi.stubGlobal('sessionStorage', { removeItem: vi.fn(), getItem: () => 'body' });
  await expect(guestOrderStorage.remove('pending')).rejects.toThrow();
});
