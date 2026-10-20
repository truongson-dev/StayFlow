import { unwrapApiResult, type ApiResult } from '@repo/shared/api';
import type {
  PmsCatalogCurrency,
  PmsHotelInput,
  PmsRoomInput,
  PmsRoomTypeInput,
  PmsSyncCounts,
} from '@repo/entities/property';
import type { RecipeSectionName } from '@repo/entities/pms-automation';
import type { RecipeReading, RecipeRecord } from '../recipe/run';

/** The Property import calls of one hotel (`createPropertyApi` bound to its accommodation). */
export interface CatalogImportPort {
  hotel(input: PmsHotelInput, signal: AbortSignal): Promise<ApiResult<PmsSyncCounts>>;
  roomTypes(items: readonly PmsRoomTypeInput[], signal: AbortSignal): Promise<ApiResult<PmsSyncCounts>>;
  rooms(
    items: readonly PmsRoomInput[],
    currency: PmsCatalogCurrency,
    signal: AbortSignal,
  ): Promise<ApiResult<PmsSyncCounts>>;
}

/**
 * Why a reading is not imported, checked before anything is sent: a list not read, a blank or repeated name or code, a room type without four whole capacities (a maximum below its standard), a room
 * whose type the PMS's own type list does not hold, or more records than one import takes.
 */
export type CatalogProblem =
  | { code: 'SECTION_MISSING'; section: RecipeSectionName }
  | { code: 'NAME_MISSING'; section: RecipeSectionName }
  | { code: 'NAME_REPEATED'; section: RecipeSectionName; name: string }
  | { code: 'CAPACITY_INVALID'; roomType: string }
  | { code: 'ROOM_TYPE_UNKNOWN'; room: string; roomType: string }
  | { code: 'TOO_MANY'; section: RecipeSectionName };

export type CatalogImport =
  | {
      ok: true;
      /** `hotel` only when the hotel's address was read and sent. */
      counts: { hotel?: PmsSyncCounts; roomTypes: PmsSyncCounts; rooms: PmsSyncCounts };
    }
  | { ok: false; problem: CatalogProblem };

/** The most records one import request takes (`PmsRoomTypesRequest`, `PmsRoomsRequest`). */
const MAX_ITEMS = 5000;

/** An identifier as the Property import compares it (`PmsCatalogPolicy.key`): NFC, trimmed, case kept. */
const key = (value: string | undefined) => (value ?? '').normalize('NFC').trim();
const optional = (value: string | undefined) => key(value) || undefined;

function currencyOf(value: string | undefined): PmsCatalogCurrency {
  const text = key(value).toLowerCase();
  if (!text) return 'UNKNOWN';
  return /(^|[^\p{L}])(vnd|vnđ)([^\p{L}]|$)|₫|đồng/u.test(text) ? 'VND' : 'OTHER';
}

const count = (value: string | undefined) => (/^\d{1,4}$/.test(key(value)) ? Number(key(value)) : undefined);

/** The first blank or repeated name or (code, else name) of one section, as the Property import refuses it. */
function identityProblem(
  section: RecipeSectionName,
  items: Array<{ name: string; code?: string }>,
): CatalogProblem | undefined {
  if (items.some((item) => !item.name)) return { code: 'NAME_MISSING', section };
  for (const identity of [
    (item: { name: string }) => item.name,
    (item: { name: string; code?: string }) => item.code ?? item.name,
  ]) {
    const seen = new Set<string>();
    for (const item of items) {
      const value = identity(item);
      if (seen.has(value)) return { code: 'NAME_REPEATED', section, name: value };
      seen.add(value);
    }
  }
  return undefined;
}

function records(readings: readonly RecipeReading[], section: RecipeSectionName): RecipeRecord[] | undefined {
  return readings.find((reading) => reading.section === section)?.records;
}

/**
 * A reading checked the way the Property import takes it, before anything is sent: each list that was read, prepared
 * (`roomTypes`, `rooms`), the hotel's address when it was read, and the currency. A room's type is checked against the
 * room types only when those were read too.
 */
export type CatalogCheck =
  | {
      ok: true;
      address?: string;
      currency: PmsCatalogCurrency;
      roomTypes?: PmsRoomTypeInput[];
      rooms?: PmsRoomInput[];
    }
  | { ok: false; problem: CatalogProblem };

/** Checks every record of the lists a reading holds; the first problem found is the reading's. */
export function checkCatalog(readings: readonly RecipeReading[]): CatalogCheck {
  const hotel = records(readings, 'HOTEL_INFO');
  const typeRecords = records(readings, 'ROOM_TYPES');
  const roomRecords = records(readings, 'ROOMS');
  if (typeRecords && typeRecords.length > MAX_ITEMS)
    return { ok: false, problem: { code: 'TOO_MANY', section: 'ROOM_TYPES' } };
  if (roomRecords && roomRecords.length > MAX_ITEMS)
    return { ok: false, problem: { code: 'TOO_MANY', section: 'ROOMS' } };

  let roomTypes: PmsRoomTypeInput[] | undefined;
  if (typeRecords) {
    roomTypes = [];
    for (const record of typeRecords) {
      const name = key(record.name);
      const [standardAdult, standardChildren, maxAdult, maxChildren] = [
        record.standardAdult,
        record.standardChildren,
        record.maxAdult,
        record.maxChildren,
      ].map(count);
      if (
        standardAdult === undefined ||
        standardChildren === undefined ||
        maxAdult === undefined ||
        maxChildren === undefined ||
        maxAdult < standardAdult ||
        maxChildren < standardChildren
      )
        return { ok: false, problem: { code: 'CAPACITY_INVALID', roomType: name } };
      roomTypes.push({
        ...(optional(record.code) ? { code: optional(record.code) } : {}),
        name,
        standardAdult,
        standardChildren,
        maxAdult,
        maxChildren,
      });
    }
    const typeProblem = identityProblem('ROOM_TYPES', roomTypes);
    if (typeProblem) return { ok: false, problem: typeProblem };
  }

  let rooms: PmsRoomInput[] | undefined;
  if (roomRecords) {
    const known = roomTypes && new Set(roomTypes.flatMap((type) => [type.name, ...(type.code ? [type.code] : [])]));
    rooms = [];
    for (const record of roomRecords) {
      const name = key(record.name);
      const type = key(record.type);
      if (known && !known.has(type))
        return { ok: false, problem: { code: 'ROOM_TYPE_UNKNOWN', room: name, roomType: type } };
      rooms.push({
        ...(optional(record.code) ? { code: optional(record.code) } : {}),
        name,
        type,
        ...(optional(record.floor) ? { floor: optional(record.floor) } : {}),
      });
    }
    const roomProblem = identityProblem('ROOMS', rooms);
    if (roomProblem) return { ok: false, problem: roomProblem };
  }
  const address = key(hotel?.[0]?.address);
  return {
    ok: true,
    ...(address ? { address } : {}),
    currency: currencyOf(hotel?.[0]?.currency),
    ...(roomTypes ? { roomTypes } : {}),
    ...(rooms ? { rooms } : {}),
  };
}

/**
 * How much of one list a reading holds against what the PMS shows: `shown` is the list's own total, absent when the
 * list shows none (read to its last page, on its one page, or scrolled to its end); `whole` says the reading proved it
 * read every record.
 */
export type CatalogCount = { section: RecipeSectionName; read: number; shown?: number; whole: boolean };

/** The room type and room counts of a reading, in that order, for the lists it holds. */
export function catalogCounts(readings: readonly RecipeReading[]): CatalogCount[] {
  return (['ROOM_TYPES', 'ROOMS'] as const).flatMap((section) => {
    const reading = readings.find((value) => value.section === section);
    if (!reading) return [];
    const read = reading.records.length;
    const proof = reading.proof;
    if (proof?.kind === 'total') return [{ section, read, shown: proof.count, whole: proof.count === read }];
    return [{ section, read, whole: proof !== undefined }];
  });
}

/**
 * Imports a complete catalog reading into Property: hotel address, room types with their capacities, then rooms
 * (whose type must already exist). Every record is checked first (`checkCatalog`), so a reading with a problem sends
 * nothing. The hotel's details are optional: without them (the section was not reached) or without an address, nothing
 * is sent for the hotel and it keeps the address set in StayFlow. A room's status is not sent: a new room starts DIRTY
 * and an existing one keeps its status. The currency the PMS showed goes with the rooms, imported last, which stamp the
 * hotel's catalog sync in StayFlow.
 */
export async function importCatalog(
  readings: readonly RecipeReading[],
  port: CatalogImportPort,
  signal: AbortSignal,
): Promise<CatalogImport> {
  if (!records(readings, 'ROOM_TYPES'))
    return { ok: false, problem: { code: 'SECTION_MISSING', section: 'ROOM_TYPES' } };
  if (!records(readings, 'ROOMS')) return { ok: false, problem: { code: 'SECTION_MISSING', section: 'ROOMS' } };
  const check = checkCatalog(readings);
  if (!check.ok) return check;
  const { address, roomTypes = [], rooms = [] } = check;
  const hotelCounts = address ? unwrapApiResult(await port.hotel({ address }, signal)) : undefined;
  const typeCounts = unwrapApiResult(await port.roomTypes(roomTypes, signal));
  const roomCounts = unwrapApiResult(await port.rooms(rooms, check.currency, signal));
  return {
    ok: true,
    counts: { ...(hotelCounts ? { hotel: hotelCounts } : {}), roomTypes: typeCounts, rooms: roomCounts },
  };
}
