import { z } from 'zod';

// Source: FinanceBusinessDayController and BusinessDayResponses.kt.
export const businessDaySchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  businessDate: z.iso.date(),
  openedAt: z.iso.datetime({ offset: true }),
  closedAt: z.iso.datetime({ offset: true }).nullable(),
  closedByActorType: z.enum(['OWNER', 'STAFF']).nullable(),
  closedByActorId: z.string().nullable(),
  note: z.string().nullable(),
});
export const closedBusinessDaySchema = businessDaySchema.extend({
  closedAt: z.iso.datetime({ offset: true }),
  closedByActorType: z.enum(['OWNER', 'STAFF']),
  closedByActorId: z.string().min(1),
});
export const businessDayHistorySchema = z.object({
  items: z.array(closedBusinessDaySchema),
  nextBefore: z.iso.date().nullable(),
});
export const businessDayIssueSchema = z.object({
  kind: z.enum(['departures', 'arrivals', 'cashShift', 'roomOccupancy']),
  referenceId: z.string(),
  label: z.string(),
});
export const businessDayChecklistSchema = z.object({
  native: z.boolean(),
  businessDate: z.iso.date(),
  latestClosableDate: z.iso.date(),
  // The instant from which `businessDate` can be closed, decided by the backend from the hotel's closing time.
  closableFrom: z.iso.datetime({ offset: true }),
  issues: z.array(businessDayIssueSchema),
});
export type BusinessDay = z.infer<typeof businessDaySchema>;
export type ClosedBusinessDay = z.infer<typeof closedBusinessDaySchema>;
export type BusinessDayChecklist = z.infer<typeof businessDayChecklistSchema>;
export type BusinessDayIssue = z.infer<typeof businessDayIssueSchema>;
