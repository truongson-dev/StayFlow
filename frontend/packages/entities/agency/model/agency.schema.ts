import { z } from 'zod';
export const agencySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  phone: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const agencyPageSchema = z.object({
  items: z.array(agencySchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});
export type Agency = z.infer<typeof agencySchema>;
