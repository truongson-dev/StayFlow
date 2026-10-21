import { z } from 'zod';

const state = z.string().regex(/^[0-9a-f]{64}$/);
export const navigationNodeSchema = z.object({
  screen: state,
  route: z.string().max(2000),
  skeleton: z.array(z.string().max(1000)).max(1000),
  description: z.string().max(1000),
});
const action = z.object({
  kind: z.enum(['CLICK', 'HOVER']),
  frameId: z.number().int().nonnegative(),
  locator: z.string().max(16000).nullable().optional(),
  ref: z.string().regex(/^(?:f[0-9]+)?e[0-9]+$/),
});
export const navigationEdgeSchema = z.object({ source: state, target: state, action });
export const navigationRunSchema = z.object({
  id: z.string().min(1),
  goal: z.string(),
  expect: z.array(z.string()).max(12),
  limits: z.object({
    maxSteps: z.number().int().positive(),
    maxModelCalls: z.number().int().positive(),
    maxDurationMs: z.number().int().positive(),
    maxObservations: z.number().int().positive(),
    maxContextChars: z.number().int().positive(),
    recordSteps: z.number().int().nonnegative(),
    maxRunSteps: z.number().int().positive(),
  }),
  recipe: z.number().int().positive().nullish(),
});
export const navigationDecisionSchema = z.object({
  id: z.string().min(1),
  requestId: z.string(),
  source: state,
  kind: z.enum(['EXPLORE', 'FRONTIER', 'GUARD', 'JUDGE', 'GOAL', 'RECOVER', 'FIELD']),
  answer: z.string(),
  probability: z.number().min(0).max(1),
  ticket: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .nullish(),
  // False when the server answered without a model (a refused Guard, a Judge of an unchanged page): no model call was spent.
  charged: z.boolean(),
});
const recipeAction = z.object({ kind: z.enum(['CLICK', 'HOVER']), locator: z.string().min(1).max(16000) });
export const navigationRecipeSchema = z.object({
  version: z.number().int().positive(),
  status: z.enum(['DRAFT', 'ACTIVE']),
  hash: state,
  sections: z.array(
    z.object({
      name: z.enum(['HOTEL_INFO', 'ROOM_TYPES', 'ROOMS']),
      goal: z.string(),
      expect: z.array(z.string()).max(12),
      entry: state,
      entryUrl: z.string().url().max(2000),
      screen: state,
      read: z.string().max(20000),
      actions: z.array(recipeAction).max(4),
    }),
  ),
  screens: z.array(navigationNodeSchema),
  routes: z.array(navigationEdgeSchema),
});
