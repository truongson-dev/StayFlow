import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, type ApiResult } from '@repo/shared/api';
import type { PmsSyncCounts } from '@repo/entities/property';
import type { RecipeReading } from '../recipe/run';
import { catalogCounts, checkCatalog, importCatalog, type CatalogImportPort } from './import';

const counts = (created: number): ApiResult<PmsSyncCounts> => ({
  ok: true,
  data: { created, updated: 0, unchanged: 0 },
});
const capacity = { standardAdult: '2', standardChildren: '1', maxAdult: '3', maxChildren: '2' };

function readings(
  overrides: Partial<Record<RecipeReading['section'], RecipeReading['records']>> = {},
): RecipeReading[] {
  return [
    { section: 'HOTEL_INFO', records: overrides.HOTEL_INFO ?? [{ address: ' 1 Bạch Đằng ', currency: 'VNĐ' }] },
    {
      section: 'ROOM_TYPES',
      records: overrides.ROOM_TYPES ?? [
        { name: 'Deluxe', code: 'DLX', ...capacity },
        { name: 'Standard', ...capacity },
      ],
      proof: { kind: 'total', count: 2 },
    },
    {
      section: 'ROOMS',
      records: overrides.ROOMS ?? [
        { name: '101', type: 'DLX', floor: '1', status: 'Sạch' },
        { name: '102', type: 'Standard', code: ' ', floor: '' },
      ],
      proof: { kind: 'end-of-list', pages: 1 },
    },
  ];
}

function port(): CatalogImportPort & { [K in keyof CatalogImportPort]: ReturnType<typeof vi.fn> } {
  return {
    hotel: vi.fn(async () => counts(0)),
    roomTypes: vi.fn(async () => counts(2)),
    rooms: vi.fn(async () => counts(2)),
  };
}

const signal = new AbortController().signal;

describe('importCatalog', () => {
  it('imports the address, the room types with their capacities, then the rooms without their status', async () => {
    const api = port();
    const result = await importCatalog(readings(), api, signal);
    expect(result).toEqual({
      ok: true,
      counts: {
        hotel: { created: 0, updated: 0, unchanged: 0 },
        roomTypes: { created: 2, updated: 0, unchanged: 0 },
        rooms: { created: 2, updated: 0, unchanged: 0 },
      },
    });
    expect(api.hotel).toHaveBeenCalledWith({ address: '1 Bạch Đằng' }, signal);
    expect(api.roomTypes).toHaveBeenCalledWith(
      [
        { code: 'DLX', name: 'Deluxe', standardAdult: 2, standardChildren: 1, maxAdult: 3, maxChildren: 2 },
        { name: 'Standard', standardAdult: 2, standardChildren: 1, maxAdult: 3, maxChildren: 2 },
      ],
      signal,
    );
    expect(api.rooms).toHaveBeenCalledWith(
      [
        { name: '101', type: 'DLX', floor: '1' },
        { name: '102', type: 'Standard' },
      ],
      'VND',
      signal,
    );
    expect(api.hotel.mock.invocationCallOrder[0]).toBeLessThan(api.roomTypes.mock.invocationCallOrder[0]!);
    expect(api.roomTypes.mock.invocationCallOrder[0]).toBeLessThan(api.rooms.mock.invocationCallOrder[0]!);
  });

  it.each([
    ['VND', 'VND'],
    ['Việt Nam đồng', 'VND'],
    ['₫', 'VND'],
    ['USD', 'OTHER'],
    ['VNDX', 'OTHER'],
    ['', 'UNKNOWN'],
    [undefined, 'UNKNOWN'],
  ])('sends the currency %s as %s with the rooms, never with the hotel', async (currency, told) => {
    const api = port();
    const result = await importCatalog(
      readings({ HOTEL_INFO: [{ address: 'A', ...(currency === undefined ? {} : { currency }) }] }),
      api,
      signal,
    );
    expect(result.ok).toBe(true);
    expect(api.rooms).toHaveBeenCalledWith(expect.any(Array), told, signal);
    expect(api.hotel).toHaveBeenCalledWith({ address: 'A' }, signal);
  });

  it.each([
    ['not read', readings().slice(1)],
    ['without an address', readings({ HOTEL_INFO: [{ address: '  ', currency: 'USD' }] })],
  ])('keeps the hotel set in StayFlow when its details are %s, and imports the lists', async (_, input) => {
    const api = port();
    const result = await importCatalog(input, api, signal);
    expect(result).toEqual({
      ok: true,
      counts: {
        roomTypes: { created: 2, updated: 0, unchanged: 0 },
        rooms: { created: 2, updated: 0, unchanged: 0 },
      },
    });
    expect(api.hotel).not.toHaveBeenCalled();
    expect(api.roomTypes).toHaveBeenCalledOnce();
    expect(api.rooms).toHaveBeenCalledWith(expect.any(Array), input.length === 3 ? 'OTHER' : 'UNKNOWN', signal);
  });

  it.each([
    ['a section not read', [readings()[0]!, readings()[1]!], { code: 'SECTION_MISSING', section: 'ROOMS' }],
    [
      'a capacity that is not a whole number',
      readings({ ROOM_TYPES: [{ name: 'Deluxe', ...capacity, maxAdult: '3 người' }] }),
      { code: 'CAPACITY_INVALID', roomType: 'Deluxe' },
    ],
    [
      'a room type without capacities',
      readings({ ROOM_TYPES: [{ name: 'Deluxe' }] }),
      { code: 'CAPACITY_INVALID', roomType: 'Deluxe' },
    ],
    [
      'a maximum below its standard',
      readings({ ROOM_TYPES: [{ name: 'Deluxe', ...capacity, maxChildren: '0' }] }),
      { code: 'CAPACITY_INVALID', roomType: 'Deluxe' },
    ],
    [
      'a blank room type name',
      readings({ ROOM_TYPES: [{ name: ' ', ...capacity }] }),
      { code: 'NAME_MISSING', section: 'ROOM_TYPES' },
    ],
    [
      'a repeated room type code',
      readings({
        ROOM_TYPES: [
          { name: 'Deluxe', code: 'D', ...capacity },
          { name: 'Double', code: 'D', ...capacity },
        ],
      }),
      { code: 'NAME_REPEATED', section: 'ROOM_TYPES', name: 'D' },
    ],
    [
      'a repeated room name',
      readings({
        ROOMS: [
          { name: '101', type: 'DLX' },
          { name: '101 ', type: 'DLX' },
        ],
      }),
      { code: 'NAME_REPEATED', section: 'ROOMS', name: '101' },
    ],
    [
      'a room whose type the PMS list does not hold',
      readings({ ROOMS: [{ name: '101', type: 'Suite' }] }),
      { code: 'ROOM_TYPE_UNKNOWN', room: '101', roomType: 'Suite' },
    ],
    [
      'more rooms than one import takes',
      readings({ ROOMS: Array.from({ length: 5001 }, (_, at) => ({ name: `${at}`, type: 'DLX' })) }),
      { code: 'TOO_MANY', section: 'ROOMS' },
    ],
  ])('sends nothing for %s', async (_, input, problem) => {
    const api = port();
    expect(await importCatalog(input, api, signal)).toEqual({ ok: false, problem });
    expect(api.hotel).not.toHaveBeenCalled();
    expect(api.roomTypes).not.toHaveBeenCalled();
    expect(api.rooms).not.toHaveBeenCalled();
  });

  it('stops at the first import Property refuses', async () => {
    const api = port();
    api.roomTypes.mockResolvedValueOnce({
      ok: false,
      error: { kind: 'http', status: 409, code: 'CONFLICT', message: 'refused' },
    });
    await expect(importCatalog(readings(), api, signal)).rejects.toBeInstanceOf(ApiRequestError);
    expect(api.rooms).not.toHaveBeenCalled();
  });
});

describe('checking a reading before it is confirmed', () => {
  it('checks only the lists a reading holds, and a room against the room types only when they were read', () => {
    const [, types, rooms] = readings();
    expect(checkCatalog([types!])).toMatchObject({ ok: true, currency: 'UNKNOWN', roomTypes: [{ code: 'DLX' }, {}] });
    expect(checkCatalog([types!])).not.toHaveProperty('rooms');
    const unknownType = { ...rooms!, records: [{ name: '101', type: 'Suite' }] };
    expect(checkCatalog([unknownType])).toMatchObject({ ok: true, rooms: [{ name: '101', type: 'Suite' }] });
    expect(checkCatalog([types!, unknownType])).toEqual({
      ok: false,
      problem: { code: 'ROOM_TYPE_UNKNOWN', room: '101', roomType: 'Suite' },
    });
  });

  it('counts what was read against what the PMS shows, and says whether each list was read whole', () => {
    const [hotel, types, rooms] = readings();
    expect(catalogCounts([hotel!, rooms!, types!])).toEqual([
      { section: 'ROOM_TYPES', read: 2, shown: 2, whole: true },
      { section: 'ROOMS', read: 2, whole: true },
    ]);
    const short = { ...types!, proof: { kind: 'total' as const, count: 3 } };
    expect(catalogCounts([short])).toEqual([{ section: 'ROOM_TYPES', read: 2, shown: 3, whole: false }]);
    expect(catalogCounts([hotel!])).toEqual([]);
    // A list proven whole on its one page or scrolled to its end shows no count of its own; one unproven is not whole.
    for (const proof of [
      { kind: 'page-size' as const, size: 10 },
      { kind: 'scroll-end' as const, loads: 1 },
    ])
      expect(catalogCounts([{ ...rooms!, proof }])).toEqual([{ section: 'ROOMS', read: 2, whole: true }]);
    expect(catalogCounts([{ ...rooms!, proof: undefined }])).toEqual([{ section: 'ROOMS', read: 2, whole: false }]);
  });
});
