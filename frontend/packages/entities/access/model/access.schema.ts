import { z } from 'zod';
import type { components } from './generated-contract';

export const myAccessSchema = z.object({
  type: z.string(),
  id: z.string(),
  accommodationId: z.string(),
  // JSON numbers outside JS's exact integer range must not silently lose revisions.
  revision: z.number().int().safe().nullable(),
  roleCodes: z.array(z.string()),
  permissionCodes: z.array(z.string()),
  delegatablePermissionCodes: z.array(z.string()),
  // Authoritative plan observation; an older server may omit it. Never infer it from grants.
  subscriptionState: z.enum(['USABLE', 'SUBSCRIPTION_REQUIRED', 'SUBSCRIPTION_EXPIRED']).optional(),
  // Additive server metadata; older servers enforce their legacy shift-bound sessions.
  requiresWorkShiftCodes: z.array(z.string()).optional(),
}) satisfies z.ZodType<components['schemas']['MyAccess']>;

export type MyAccess = z.infer<typeof myAccessSchema>;

// AuthorizationResponses.kt: JSON Set fields are arrays; Long revisions remain safe integers.
export const permissionSchema = z.object({
  code: z.string(),
  domainCode: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  staffAssignable: z.boolean(),
  active: z.boolean(),
});
export const roleTemplateSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
  permissionCodes: z.array(z.string()),
});
export const staffAccessSchema = z.object({
  staffId: z.string(),
  accommodationId: z.string(),
  revision: z.number().int().safe().nonnegative(),
  roleCodes: z.array(z.string()),
  permissionCodes: z.array(z.string()),
  delegatablePermissionCodes: z.array(z.string()),
});
export const accessChangeSchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  targetStaffId: z.string(),
  actorType: z.string(),
  actorId: z.string(),
  action: z.string(),
  beforeState: z.record(z.string(), z.array(z.string())),
  afterState: z.record(z.string(), z.array(z.string())),
  revision: z.number().int().safe().nonnegative(),
  occurredAt: z.iso.datetime({ offset: true }),
});
export const accessChangePageSchema = z.object({
  items: z.array(accessChangeSchema),
  nextCursor: z.string().nullable(),
});
export const accessHistoryFilterSchema = z.object({
  staffId: z.string().optional(),
  cursor: z.string().max(1024).optional(),
  size: z.number().int().min(1).max(100).optional(),
});
export type Permission = z.infer<typeof permissionSchema>;
export type RoleTemplate = z.infer<typeof roleTemplateSchema>;
export type StaffAccess = z.infer<typeof staffAccessSchema>;
export type AccessChange = z.infer<typeof accessChangeSchema>;
export type AccessChangePage = z.infer<typeof accessChangePageSchema>;
export type AccessHistoryFilter = z.infer<typeof accessHistoryFilterSchema>;
