import { z } from 'zod';
export const adminPermissionSchema = z.object({
  code: z.string(),
  domainCode: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
});
export const adminAccountAccessSchema = z.object({
  accountId: z.string(),
  identityId: z.string(),
  type: z.enum(['ADMIN', 'AGENCY']),
  email: z.string().nullable(),
  active: z.boolean(),
  revision: z.number().int().nonnegative(),
  permissionCodes: z.array(z.string()),
  /** R7-12: an Admin's display name; null for an Agency account, which the Agency directory names. */
  name: z.string().nullable().optional(),
});
export const adminTemplateSchema = z.object({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  active: z.boolean(),
  permissionCodes: z.array(z.string()),
  revision: z.number().int().nonnegative(),
});
export const adminAccessChangeSchema = z.object({
  id: z.string(),
  actorAccountId: z.string(),
  targetAccountId: z.string(),
  action: z.string(),
  before: z.array(z.string()),
  after: z.array(z.string()),
  revision: z.number().int(),
  occurredAt: z.iso.datetime({ offset: true }),
});
export const adminPageSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number().int(),
    size: z.number().int(),
    hasNext: z.boolean(),
  });
export type AdminPermission = z.infer<typeof adminPermissionSchema>;
export type AdminAccountAccess = z.infer<typeof adminAccountAccessSchema>;
export type AdminTemplate = z.infer<typeof adminTemplateSchema>;
