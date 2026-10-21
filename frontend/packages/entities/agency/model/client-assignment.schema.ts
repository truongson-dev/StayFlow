import { z } from 'zod';
export const agencyClientKindSchema = z.enum(['ACCOMMODATION', 'TRIAL_REQUEST']);
export const agencyResponsibilitySchema = z.enum(['CONSULTING', 'CUSTOMER_CARE']);
export const agencyClientAssignmentSchema = z.object({
  id: z.string().min(1),
  membershipId: z.string().min(1),
  accountId: z.string().min(1),
  name: z.string(),
  responsibility: agencyResponsibilitySchema,
  startsAt: z.iso.datetime({ offset: true }),
});
export type AgencyClientKind = z.infer<typeof agencyClientKindSchema>;
export type AgencyResponsibility = z.infer<typeof agencyResponsibilitySchema>;
export type AgencyClientAssignment = z.infer<typeof agencyClientAssignmentSchema>;
export const agencyResponsibilityLabels = { CONSULTING: 'Tư vấn', CUSTOMER_CARE: 'Chăm sóc khách hàng' } as const;
