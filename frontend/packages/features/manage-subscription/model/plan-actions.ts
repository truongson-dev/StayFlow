import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  subscriptionPlanSchema,
  subscriptionPlanKindSchema,
  subscriptionKeys,
  ownerSubscriptionSchema,
  subscriptionMonthsSchema,
} from '@repo/entities/subscription';
/**
 * The cross-field refusals of the plan and assignment schemas. Those an editor can produce are raised on the field
 * where they are fixed; the kind rules stay on the whole plan because choosing a kind resets what they check.
 */
export const planRefusal = {
  partialLimits: 'Hạn mức cần nhập đủ ba giá trị.',
  unpriced: 'Nhập giá trước khi mở bán.',
  contractNotCombo: 'Chỉ combo hỗ trợ hợp đồng.',
  featureLimits: 'Cụm tính năng không thay đổi hạn mức.',
  capacityLimits: 'Mức mở rộng chỉ tăng hạn mức.',
  nestedComponents: 'Các cụm phải độc lập.',
  duplicateTerms: 'Kỳ hạn không được trùng.',
} as const;
const limit = z.number().int().min(0).max(100000).nullable();
export const planDraftSchema = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/),
    expectedVersionId: z.string().nullable(),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500),
    propertyLimit: limit,
    roomLimit: limit,
    staffLimit: limit,
    prices: z
      .array(
        z.object({
          months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
          amount: z.number().int().min(0).max(100000000000),
        }),
      )
      .max(4),
    permissionCodes: z.array(z.string()).max(1000),
    available: z.boolean(),
    kind: subscriptionPlanKindSchema.default('COMBO'),
    componentCodes: z.array(z.string()).max(100).default([]),
  })
  .refine(
    (p) =>
      [p.propertyLimit, p.roomLimit, p.staffLimit].every((x) => x === null) ||
      [p.propertyLimit, p.roomLimit, p.staffLimit].every((x) => x !== null),
    { message: planRefusal.partialLimits, path: ['propertyLimit'] },
  )
  .refine((p) => (p.propertyLimit === null ? p.prices.length === 0 : !p.available || p.prices.length > 0), {
    message: planRefusal.unpriced,
    path: ['prices'],
  })
  .refine((p) => p.kind === 'COMBO' || p.propertyLimit !== null, planRefusal.contractNotCombo)
  .refine(
    (p) => p.kind !== 'FEATURE' || [p.propertyLimit, p.roomLimit, p.staffLimit].every((x) => x === 0),
    planRefusal.featureLimits,
  )
  .refine(
    (p) =>
      p.kind !== 'CAPACITY' ||
      (p.permissionCodes.length === 0 && [p.propertyLimit, p.roomLimit, p.staffLimit].some((x) => (x ?? 0) > 0)),
    { message: planRefusal.capacityLimits, path: ['propertyLimit'] },
  )
  .refine((p) => p.kind === 'COMBO' || p.componentCodes.length === 0, planRefusal.nestedComponents)
  .refine((p) => new Set(p.prices.map((x) => x.months)).size === p.prices.length, {
    message: planRefusal.duplicateTerms,
    path: ['prices'],
  });
export type PlanDraft = z.infer<typeof planDraftSchema>;
type Context = { client: HttpClient; queryClient: QueryClient; sessionScope: string; getScope: () => string | null };
export function savePlanMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: PlanDraft) => {
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await ctx.client.request('/api/subscriptions/plans', subscriptionPlanSchema, {
          method: 'PUT',
          json: planDraftSchema.parse(input),
        }),
      );
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      await ctx.queryClient.invalidateQueries({ queryKey: subscriptionKeys.all(ctx.sessionScope) });
      return result;
    },
  });
}
export const subscriptionAssignmentSchema = z
  .object({
    subscriptionId: z.string().nullable(),
    expectedRevision: z.string().nullable(),
    planCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/),
    accommodationIds: z.array(z.string().min(1)).min(1).max(100),
    contractPropertyLimit: z.number().int().min(1).max(100000).nullable(),
    contractRoomLimit: z.number().int().min(1).max(100000).nullable(),
    contractStaffLimit: z.number().int().min(1).max(100000).nullable(),
    months: subscriptionMonthsSchema,
  })
  .refine((p) => (p.subscriptionId === null) === (p.expectedRevision === null), 'Thông tin gói đã thay đổi.')
  .refine((p) => new Set(p.accommodationIds).size === p.accommodationIds.length, 'Cơ sở không được trùng.')
  .refine(
    (p) =>
      [p.contractPropertyLimit, p.contractRoomLimit, p.contractStaffLimit].every((x) => x === null) ||
      [p.contractPropertyLimit, p.contractRoomLimit, p.contractStaffLimit].every((x) => x !== null),
    { message: planRefusal.partialLimits, path: ['contractPropertyLimit'] },
  );
export type SubscriptionAssignment = z.infer<typeof subscriptionAssignmentSchema>;
export function assignSubscriptionMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: SubscriptionAssignment) => {
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await ctx.client.request('/api/subscriptions/assignments', ownerSubscriptionSchema, {
          method: 'PUT',
          json: subscriptionAssignmentSchema.parse(input),
        }),
      );
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      await ctx.queryClient.invalidateQueries({ queryKey: subscriptionKeys.all(ctx.sessionScope) });
      return result;
    },
  });
}
