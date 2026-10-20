import { z } from 'zod';
import { taskCategorySchema } from '@repo/entities/task';

// Guest requests carry their Analytics process case; staff-created tasks omit it. Backend rejects a case from staff.
export const createTaskInputSchema = z.object({
  category: taskCategorySchema,
  content: z.string().trim().min(1).max(10000),
  roomId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).optional(),
});
export type CreateTaskInput = z.input<typeof createTaskInputSchema>;
