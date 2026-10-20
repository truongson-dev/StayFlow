import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '@repo/shared/api';
import { createCatalogImportPort } from './catalog-port';

describe('createCatalogImportPort', () => {
  it('posts each catalog list to the hotel pms-sync endpoint with the same payloads', async () => {
    const request = vi.fn().mockResolvedValue({ ok: true, data: { created: 1, updated: 0, unchanged: 0 } });
    const port = createCatalogImportPort({ request } as unknown as HttpClient, 'hotel 1');
    const signal = new AbortController().signal;

    await port.hotel({ address: 'A' }, signal);
    await port.roomTypes(
      [{ name: 'Std', code: 'S', standardAdult: 2, standardChildren: 0, maxAdult: 2, maxChildren: 1 }],
      signal,
    );
    await port.rooms([{ name: '101', type: 'Std' }], 'VND', signal);

    const base = '/api/property/accommodations/hotel%201/pms-sync';
    expect(request.mock.calls.map(([path, , init]) => [path, init.method, init.json])).toEqual([
      [`${base}/hotel-info`, 'POST', { address: 'A' }],
      [
        `${base}/room-types`,
        'POST',
        { items: [{ name: 'Std', code: 'S', standardAdult: 2, standardChildren: 0, maxAdult: 2, maxChildren: 1 }] },
      ],
      [`${base}/rooms`, 'POST', { items: [{ name: '101', type: 'Std' }], currency: 'VND' }],
    ]);
  });
});
