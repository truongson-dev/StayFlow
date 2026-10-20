import { z } from 'zod';

// Source: backend/src/main/kotlin/com/diid/stayflow/reporting/adapter/inbound/web/response/ReportingResponses.kt
// (AnalyticsPeriodResponse … DemandAnalyticsResponse). Notice codes, tones and share keys stay strings so a code added
// later never blanks the page; the Console words the known ones and leaves out any other notice.
const count = z.number().int();
const instant = z.iso.datetime({ offset: true });

/**
 * The period read, as the first and the last included minute, and the span of the same length right before it that
 * it is compared with.
 */
export const analyticsPeriodSchema = z.object({
  from: instant,
  to: instant,
  previousFrom: instant,
  previousTo: instant,
});

/** One slice of a whole: whole-number percents of the slices of a chart add up to 100. */
export const analyticsShareSchema = z.object({
  key: z.string(),
  count: count,
  percent: count,
  /** Name carried by the backend where the key is an id (a room type); null where the key is a code. */
  label: z.string().nullable(),
});

/** `tone` is INFO, CAUTION or ALERT; `params` hold the figures the sentence names. */
export const analyticsNoticeSchema = z.object({
  code: z.string(),
  tone: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
});

export const guestAnalyticsSchema = z.object({
  period: analyticsPeriodSchema,
  /** Arrivals that were decided: stayed, cancelled or did not come. */
  bookings: count,
  /** False under twenty arrivals: the figures are still there, but the backend sends no notices. */
  enough: z.boolean(),
  notices: z.array(analyticsNoticeSchema),
  /** ISO 3166-1 alpha-2 codes, the largest five, and OTHER for the rest. */
  nationalities: z.array(analyticsShareSchema),
  /** UNDER_18, A18_29, A30_44, A45_59, A60_PLUS. */
  ageBands: z.array(analyticsShareSchema),
  /** male, female, other. */
  genders: z.array(analyticsShareSchema),
  /** Booking source codes, the largest five, and OTHER for the rest. */
  sources: z.array(analyticsShareSchema),
});

/** What one bar of the cash chart stands for. */
export const cashUnits = ['HOUR', 'DAY', 'WEEK'] as const;
export type CashUnit = (typeof cashUnits)[number];

/** Money in and out between `from` (included) and `until` (not included). */
export const cashBucketSchema = z.object({
  from: instant,
  until: instant,
  income: z.number().int(),
  expense: z.number().int(),
});

export const cashAnalyticsSchema = z.object({
  period: analyticsPeriodSchema,
  enough: z.boolean(),
  notices: z.array(analyticsNoticeSchema),
  income: z.number().int(),
  expense: z.number().int(),
  /** Hours up to two days, days up to 31 hotel dates, Monday-start weeks beyond; the first and last are cut at the period's ends. */
  unit: z.enum(cashUnits),
  buckets: z.array(cashBucketSchema),
  /** SUPPLIER, SALARY, UTILITY, OTHER. */
  expenses: z.array(analyticsShareSchema),
  /** CASH, BANK_TRANSFER, CARD, EWALLET, OTA_COLLECT. */
  methods: z.array(analyticsShareSchema),
});

export const heatmapMonthSchema = z.object({
  /** yyyy-MM. */
  month: z.string(),
  /** Monday to Sunday: percent of rooms sold, null where no room was on sale that weekday of the month. */
  cells: z.array(z.number().int().nullable()),
});

export const demandAnalyticsSchema = z.object({
  period: analyticsPeriodSchema,
  bookings: count,
  enough: z.boolean(),
  notices: z.array(analyticsNoticeSchema),
  heatmap: z.array(heatmapMonthSchema),
  /** SAME_DAY, DAYS_1_3, DAYS_4_7, DAYS_8_30, OVER_30. */
  leadTimes: z.array(analyticsShareSchema),
  /** Room type id as key and its name as label; OTHER for the rest. */
  roomTypes: z.array(analyticsShareSchema),
});

export type AnalyticsPeriod = z.infer<typeof analyticsPeriodSchema>;
export type AnalyticsShare = z.infer<typeof analyticsShareSchema>;
export type AnalyticsNotice = z.infer<typeof analyticsNoticeSchema>;
export type GuestAnalytics = z.infer<typeof guestAnalyticsSchema>;
export type CashBucket = z.infer<typeof cashBucketSchema>;
export type CashAnalytics = z.infer<typeof cashAnalyticsSchema>;
export type HeatmapMonth = z.infer<typeof heatmapMonthSchema>;
export type DemandAnalytics = z.infer<typeof demandAnalyticsSchema>;
