import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/reporting/adapter/inbound/web/response/ReportingResponses.kt
// Column kinds: reporting/application/service/ReportingResultMapper.kt sends `ReportColumnKind.name.lowercase()`.
/*
 * Room status codes, exception keys and audit kinds stay strings so a code added later never blanks the screen;
 * the Console labels the known ones and shows any other code as sent.
 */
const count = z.number().int();
const money = z.number().int();
export const dashboardAttentionKeySchema = z.enum([
  'ARRIVING',
  'DEPARTING',
  'OVERDUE',
  'RESERVED',
  'HOUSEKEEPING_OPEN',
  'MAINTENANCE_OPEN',
  'DEBTS_UNSETTLED',
  'STOCK_LOW',
]);

/**
 * B75: `sold` counts distinct physical rooms with an overnight stay and `revenue` is their overnight room revenue
 * (ADR and RevPAR divide it); HOUR stays are day use, counted and earned apart in `dayUse` / `dayUseRevenue`.
 */
export const kpiDaySchema = z.object({
  date: z.iso.date(),
  sold: count,
  /** Unknown historical capacity is null, never a fabricated zero. */
  available: count.nullable(),
  revenue: money,
  /** Percent with one decimal (`OCC = sold / available × 100`), computed by the backend. */
  occupancy: z.number().nullable(),
  adr: money,
  revpar: money.nullable(),
  dayUse: count,
  dayUseRevenue: money,
});
export const kpiSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  sold: count,
  /** Unknown historical capacity is null, never a fabricated zero. */
  available: count.nullable(),
  revenue: money,
  occupancy: z.number().nullable(),
  adr: money,
  revpar: money.nullable(),
  days: z.array(kpiDaySchema),
  dayUse: count,
  dayUseRevenue: money,
});
export const dashboardSchema = z.object({
  date: z.iso.date(),
  /** Last 7 business days up to `date`. */
  kpi: kpiSchema,
  rooms: z.object({
    total: count,
    /** Physical room status code (READY, OCCUPIED, DIRTY, MAINTENANCE…) to room count. */
    byStatus: z.record(z.string(), count),
    /** Booking business state (RESERVED, ARRIVING, DEPARTING, OVERDUE) to room count. */
    byBusinessState: z.record(z.string(), count),
  }),
  /** HOUSEKEEPING_OPEN, MAINTENANCE_OPEN, DEBTS_UNSETTLED, STOCK_LOW. */
  exceptions: z.array(z.object({ key: z.string(), count })),
  /** Total revenue (room, services, surcharges, fees, less discounts; before VAT) of the last 7 business days. */
  revenue: z.array(z.object({ date: z.iso.date(), revenue: money })),
  /** Bookings by source over the last 30 days. */
  sources: z.array(z.object({ source: z.string(), bookings: count, revenue: money })),
  /** Role- and PMS-eligible operational cards; every eligible key is present even when its count is zero. */
  attention: z.object({
    items: z.array(z.object({ key: dashboardAttentionKeySchema, count })),
  }),
});

export const reportCatalogEntrySchema = z.object({ key: z.string(), title: z.string(), group: z.string() });
export const reportCatalogSchema = z.array(reportCatalogEntrySchema);

export const reportColumnKindSchema = z.enum(['text', 'number', 'money', 'percent']);
export const reportCellSchema = z.union([z.string(), z.number(), z.null()]);
export const reportSchema = z.object({
  key: z.string(),
  title: z.string(),
  from: z.iso.date(),
  to: z.iso.date(),
  columns: z.array(z.object({ key: z.string(), label: z.string(), kind: reportColumnKindSchema })),
  rows: z.array(z.record(z.string(), reportCellSchema)),
  /** Sum of the count and money columns; OCC / ADR / RevPAR recomputed from the sums by the backend. */
  totals: z.record(z.string(), reportCellSchema),
});

export const nightAuditItemSchema = z.object({
  /** OCCUPIED_NO_GUEST, AVAILABLE_WITH_GUEST, HOUSEKEEPING_OVER_24H, OVERDUE_CHECKOUT, CASH_SHIFT_NOT_CLOSED, EINVOICE_STUCK. */
  kind: z.string(),
  roomId: z.string().nullable(),
  roomCode: z.string().nullable(),
  bookingId: z.string().nullable(),
  bookingCode: z.string().nullable(),
  reservationId: z.string().nullable().default(null),
  reservationCode: z.string().nullable().default(null),
  referenceId: z.string().nullable(),
  since: z.iso.datetime({ offset: true }).nullable(),
});
/**
 * B38: the audited date's cells of the daily revenue report (`bookings`…`vat`, `fees` the cancellation and no-show
 * fees net of waivers, B72) and of the occupancy report (`sold`…`revpar`, `dayUse`, `overnightRevenue`,
 * `dayUseRevenue`, B75), built by the same code, so the audit always equals both reports.
 */
export const nightAuditFiguresSchema = z.object({
  sold: count,
  /** Unknown historical capacity is null, never a fabricated zero. */
  available: count.nullable(),
  occupancy: z.number().nullable(),
  adr: money,
  revpar: money.nullable(),
  bookings: count,
  room: money,
  service: money,
  surcharge: money,
  discount: money,
  adjustment: money,
  fees: money,
  revenue: money,
  vat: money,
  dayUse: count,
  overnightRevenue: money,
  dayUseRevenue: money,
});
export const nightAuditSchema = z.object({
  date: z.iso.date(),
  generatedAt: z.iso.datetime({ offset: true }),
  // R6-web-05: the instant the checks describe, the end of a closed business date; absent from older servers.
  asOf: z.iso.datetime({ offset: true }).optional(),
  summary: z.record(z.string(), count),
  total: count,
  items: z.array(nightAuditItemSchema),
  truncated: z.boolean().optional(),
  figures: nightAuditFiguresSchema,
  /** Missing on older servers means unknown, not a claim that historical stay coverage is complete. */
  stayHistoryComplete: z.boolean().optional(),
  stayHistoryKnownFrom: z.iso.datetime({ offset: true }).nullable().optional(),
});

export type Dashboard = z.infer<typeof dashboardSchema>;
export type KpiDay = z.infer<typeof kpiDaySchema>;
export type ReportCatalogEntry = z.infer<typeof reportCatalogEntrySchema>;
export type ReportColumnKind = z.infer<typeof reportColumnKindSchema>;
export type ReportCell = z.infer<typeof reportCellSchema>;
export type Report = z.infer<typeof reportSchema>;
export type NightAuditItem = z.infer<typeof nightAuditItemSchema>;
export type NightAudit = z.infer<typeof nightAuditSchema>;
export type NightAuditFigures = z.infer<typeof nightAuditFiguresSchema>;
