import { z } from 'zod';

// Source: task/adapter/inbound/web/response/TaskResponses.kt and domain/model/Task.kt.
export const taskCategorySchema = z.enum([
  'house-keeping',
  'supplies',
  'serving',
  'maintenance',
  'complaint',
  'emergency',
  'other',
]);
export const taskStatusSchema = z.enum([
  'broadcasted',
  'claimed',
  'escalated_to_reception',
  'force_assigned',
  'completed',
  'cancelled_by_guest',
  'cancelled_by_reception',
]);
export const taskSchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  roomId: z.string().nullable(),
  reservationId: z.string().nullable(),
  category: taskCategorySchema,
  content: z.string(),
  status: taskStatusSchema,
  createdByStaffId: z.string().nullable(),
  origin: z.string(),
  ownerStaffId: z.string().nullable(),
  /** Current viewer eligibility, decided by Task policy on list/detail reads. */
  canClaim: z.boolean(),
  lastEditedAt: z.iso.datetime({ offset: true }).nullable().optional(),
  lastEditedByStaffId: z.string().nullable().optional(),
  /** Full name of the stay's booker; sent to staff and the Owner only, null for internal tasks. */
  guestName: z.string().nullable().optional(),
  processingStartedAt: z.iso.datetime({ offset: true }).nullish(),
  processingReminderAt: z.iso.datetime({ offset: true }).nullish(),
  processingDeadlineAt: z.iso.datetime({ offset: true }).nullish(),
  processingRemindedAt: z.iso.datetime({ offset: true }).nullish(),
  processingEscalatedAt: z.iso.datetime({ offset: true }).nullish(),
  waitingSlaAnchor: z.iso.datetime({ offset: true }).nullish(),
  deferredUntil: z.iso.datetime({ offset: true }).nullish(),
  /** Server classifies occupied-room work; checkout cleaning can also carry a reservation ID. */
  stayoverHousekeeping: z.boolean().optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
/** How a task offer ended, readable by pool staff after someone else took it (TaskOfferResponse). */
export const taskOfferSchema = z.object({
  id: z.string(),
  roomId: z.string().nullable(),
  category: taskCategorySchema,
  content: z.string(),
  status: taskStatusSchema,
  ownerStaffId: z.string().nullable(),
  ownerName: z.string().nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const taskAttachmentSchema = z.object({
  id: z.string(),
  purpose: z.enum(['request', 'evidence']),
  filename: z.string().nullable(),
  mediaType: z.string(),
  sizeBytes: z.number().int().positive(),
  uploadedAt: z.iso.datetime({ offset: true }),
});
export const taskActivitySchema = z.object({
  id: z.string(),
  actorStaffId: z.string().nullable(),
  actorReservationId: z.string().nullable(),
  action: z.string(),
  /** escalated: overdue_unclaimed | no_staff_on_duty; release to reception: release; otherwise null (also old rows/other actions). */
  routingReason: z.string().nullish(),
  /** Waiting SLA minutes snapshotted only for overdue_unclaimed; otherwise null, including old rows. */
  routingThresholdMinutes: z.number().int().positive().nullish(),
  details: z.record(z.string(), z.string()),
  occurredAt: z.iso.datetime({ offset: true }),
});
/** Task.MAX_HANDOVER_REASON: the longest reason kept when a task is released or reassigned. */
export const MAX_HANDOVER_REASON = 500;
export const taskStaffSchema = z.object({ id: z.string(), name: z.string() });
export const taskPaginationSchema = z.object({
  page: z.number().int().min(0).max(100000).default(0),
  size: z.number().int().min(1).max(100).default(50),
});
const pageFields = { page: z.number().int(), size: z.number().int(), hasNext: z.boolean() };
export const taskPageSchema = z.object({ items: z.array(taskSchema), ...pageFields });
export const taskActivityPageSchema = z.object({ items: z.array(taskActivitySchema), ...pageFields });
export type Task = z.infer<typeof taskSchema>;
export type TaskOffer = z.infer<typeof taskOfferSchema>;
export type TaskAttachment = z.infer<typeof taskAttachmentSchema>;
export type TaskActivity = z.infer<typeof taskActivitySchema>;
export type TaskPagination = z.input<typeof taskPaginationSchema>;

/** Optional server-side predicates for task lists; activity pagination remains separate. */
export const taskListFiltersSchema = z.object({
  category: taskCategorySchema.optional(),
  search: z
    .string()
    .trim()
    .transform((value) => value || undefined)
    .optional(),
  source: z.enum(['guest', 'internal', 'system']).optional(),
  /** One status, or `open` for every status neither completed nor cancelled (R5-26). */
  status: z.union([taskStatusSchema, z.literal('open')]).optional(),
  /** Concrete statuses are OR-ed before pagination; source/search/dates remain AND predicates. */
  statuses: z.array(taskStatusSchema).min(1).max(7).optional(),
  createdFrom: z.iso.datetime({ offset: true }).optional(),
  createdUntil: z.iso.datetime({ offset: true }).optional(),
  ownerStaffId: z.string().trim().min(1).optional(),
  roomId: z.string().trim().min(1).optional(),
  overdue: z.boolean().optional(),
  sort: z.enum(['created_desc', 'updated_desc']).optional(),
});
export const taskListInputSchema = taskPaginationSchema
  .extend(taskListFiltersSchema.shape)
  .refine((input) => !(input.status && input.statuses), { message: 'Choose status or statuses', path: ['statuses'] })
  .refine(
    (input) =>
      !input.createdFrom || !input.createdUntil || Date.parse(input.createdFrom) < Date.parse(input.createdUntil),
    { message: 'Invalid task creation interval', path: ['createdUntil'] },
  );
export type TaskListFilters = z.input<typeof taskListFiltersSchema>;
export type TaskListInput = z.input<typeof taskListInputSchema>;
