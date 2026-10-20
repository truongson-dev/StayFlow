import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/dataimport/adapter/inbound/web/response/DataImportResponses.kt
// Sheet and column keys are the backend's `ImportSheet` / `ImportColumn` constant names
// (dataimport/domain/model/ImportSheet.kt); they stay strings so a key added later never blanks the screen.
const count = z.number().int().nonnegative();
const params = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

/** A row the import refused, with the reason code and the column to fix when one is to blame. */
export const importRowErrorSchema = z.object({
  sheet: z.string(),
  row: z.number().int().positive(),
  code: z.string(),
  column: z.string().nullish(),
  params: params.nullish(),
});

/** A row to add or change: what the file said, keyed by column. The apply call sends it back unchanged. */
export const importRowSchema = z.object({
  sheet: z.string(),
  number: z.number().int().positive(),
  cells: z.record(z.string(), z.string()),
});

/** Why a sheet of the file was left out because the person may not import it (`DATA_IMPORT_SHEET_NOT_ALLOWED`). */
export const importSheetNotAllowed = 'DATA_IMPORT_SHEET_NOT_ALLOWED';

/** Why a sheet of the file was left out because it lacks a column the import needs (`DATA_IMPORT_SHEET_COLUMNS_MISSING`). */
export const importSheetColumnsMissing = 'DATA_IMPORT_SHEET_COLUMNS_MISSING';

export const importSkippedSheetSchema = z.object({ name: z.string(), code: z.string() });

/**
 * What an import found (preview) or did (apply). `errors` lists at most 200 rows while `error` counts all of them;
 * `rows` are the rows to add or change. `applied` is true only when everything was saved. `readRows` is every row the
 * file held, the refused ones too (and the rows of a sheet left out for a missing column), as the file read them: the
 * download of "what was read" sends them back.
 */
export const importReportSchema = z.object({
  applied: z.boolean(),
  add: count,
  change: count,
  unchanged: count,
  error: count,
  errors: z.array(importRowErrorSchema),
  rows: z.array(importRowSchema),
  readRows: z.array(importRowSchema),
  skipped: z.array(importSkippedSheetSchema),
});

export type ImportRowError = z.infer<typeof importRowErrorSchema>;
export type ImportRow = z.infer<typeof importRowSchema>;
export type ImportReport = z.infer<typeof importReportSchema>;

/** Where the file comes from: the StayFlow template, or another system whose columns the backend works out itself. */
export type ImportSource = 'TEMPLATE' | 'EXTERNAL';

/** The sheet keys, in the order the backend imports them (`ImportSheet`). */
export const importSheets = ['FLOORS', 'ROOM_TYPES', 'ROOMS', 'ITEMS', 'SUPPLIERS'] as const;
export type ImportSheetKey = (typeof importSheets)[number];

// Floors, room types and rooms are read together (rooms refer to both others), so each of them needs all of these.
const propertyCatalog = [
  'property.floor.read',
  'property.room_type.read',
  'property.room.read',
  'property.room_status.read',
] as const;

/**
 * Permissions each sheet needs (`ImportPermission.of`): an imported row goes through the same use case as a row typed
 * by hand, so the person needs the rights of the catalog's own screens. The backend imports exactly the sheets whose
 * permissions all hold.
 */
export const importSheetPermissions: Record<ImportSheetKey, readonly string[]> = {
  FLOORS: [...propertyCatalog, 'property.floor.create', 'property.floor.update'],
  ROOM_TYPES: [
    ...propertyCatalog,
    'property.room_type.create',
    'property.room_type.update',
    'pricing.rate.read',
    'pricing.rate.update',
  ],
  ROOMS: [...propertyCatalog, 'property.room.create', 'property.room.update'],
  ITEMS: ['inventory.item.read', 'inventory.item.manage'],
  SUPPLIERS: ['inventory.supplier.read', 'inventory.supplier.manage'],
};

/** The sheets a person with these rights may import; effective rights already carry the hotel's plan. */
export const importableSheets = (can: (permission: string) => boolean): ImportSheetKey[] =>
  importSheets.filter((sheet) => importSheetPermissions[sheet].every(can));

/** The file size the backend reads (`ImportLimits.MAX_FILE_BYTES`). Checked before sending so a big file fails at once. */
export const IMPORT_MAX_FILE_BYTES = 2 * 1024 * 1024;
