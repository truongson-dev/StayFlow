import { z } from 'zod';
export const agencyMemberRoleSchema = z.enum(['ADMINISTRATOR', 'CONSULTANT', 'CUSTOMER_CARE']);
export type AgencyMemberRole = z.infer<typeof agencyMemberRoleSchema>;
export const agencyMemberRoleLabels = {
  ADMINISTRATOR: 'Quản trị Agency',
  CONSULTANT: 'Tư vấn',
  CUSTOMER_CARE: 'Chăm sóc khách hàng',
} as const;
export const agencyMemberSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  name: z.string(),
  // Reads preserve stored legacy emails; creation and changed login emails are validated by the feature.
  email: z.string(),
  administrator: z.boolean(),
  role: agencyMemberRoleSchema,
  active: z.boolean(),
  joinedAt: z.iso.datetime(),
  phone: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export const agencyWorkspaceSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string(),
  currentMembershipId: z.string().min(1),
  canManage: z.boolean(),
  canAssign: z.boolean(),
  members: z.array(agencyMemberSchema),
});
export type AgencyMember = z.infer<typeof agencyMemberSchema>;
