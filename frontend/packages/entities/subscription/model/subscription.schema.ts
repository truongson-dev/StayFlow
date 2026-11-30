import { z } from 'zod';
export const subscriptionPriceSchema = z.object({
  months: z.number().int().positive(),
  amount: z.number().int().nonnegative(),
  currency: z.literal('VND'),
});
/** BASE, FEATURE and CAPACITY plans are the parts a COMBO bundles. */
export const subscriptionPlanKindSchema = z.enum(['BASE', 'FEATURE', 'CAPACITY', 'COMBO']);
export const subscriptionPlanSchema = z.object({
  versionId: z.string(),
  code: z.string(),
  name: z.string(),
  roomLimit: z.number().int().nonnegative().nullable(),
  staffLimit: z.number().int().nonnegative().nullable(),
  propertyLimit: z.number().int().nonnegative().nullable(),
  prices: z.array(subscriptionPriceSchema),
  description: z.string().default(''),
  permissionCodes: z.array(z.string()).default([]),
  revision: z.number().int().positive().default(1),
  available: z.boolean().default(true),
  kind: subscriptionPlanKindSchema.default('COMBO'),
  componentCodes: z.array(z.string()).default([]),
});
export const paymentQrSchema = z.object({
  scope: z.string(),
  agencyId: z.string().nullable(),
  label: z.string(),
  imageDataUrl: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/),
  revision: z.string().uuid(),
  updatedAt: z.string(),
});
export const paymentQrEnvelopeSchema = z.object({ qr: paymentQrSchema.nullable() });
export const paymentQrScopeSchema = z.object({ id: z.string(), name: z.string() });
export type SubscriptionPlan = z.infer<typeof subscriptionPlanSchema>;
export type PaymentQr = z.infer<typeof paymentQrSchema>;
export type PaymentQrTarget = { kind: 'company' } | { kind: 'agency'; id: string } | { kind: 'property'; id: string };
export function paymentQrPath(target: PaymentQrTarget) {
  const base = '/api/subscriptions';
  return target.kind === 'property'
    ? `${base}/accommodations/${encodeURIComponent(target.id)}/payment-qr`
    : target.kind === 'agency'
      ? `${base}/payment-qrs/agencies/${encodeURIComponent(target.id)}`
      : `${base}/payment-qrs/company`;
}

export const entitlementDefinitionSchema = z.object({
  code: z.string(),
  group: z.string(),
  name: z.string(),
  description: z.string().nullable(),
});
export type EntitlementDefinition = z.infer<typeof entitlementDefinitionSchema>;
export const ownerSubscriptionSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  planCode: z.string(),
  revision: z.string(),
  accommodationIds: z.array(z.string()),
  contractPropertyLimit: z.number().nullable(),
  contractRoomLimit: z.number().nullable(),
  contractStaffLimit: z.number().nullable(),
  updatedAt: z.string(),
  /** The current term: set by an Admin apply or renewal; every property action locks at `expiresAt`. */
  startsAt: z.string(),
  expiresAt: z.string(),
  configured: z.boolean().default(false),
  optionCodes: z.array(z.string()).default([]),
  optionQuantities: z.record(z.string(), z.number().int().min(1).max(100000)).default({}),
  months: z.number().int().default(1),
  agreedAmount: z.number().int().nonnegative().nullable().default(null),
  effectivePropertyLimit: z.number().int().nullable().optional(),
  effectiveRoomLimit: z.number().int().nullable().optional(),
  effectiveStaffLimit: z.number().int().nullable().optional(),
});
export const subscriptionUsageSchema = z.object({
  accommodationId: z.string(),
  rooms: z.number().int().nonnegative(),
  staff: z.number().int().nonnegative(),
});
export type SubscriptionUsage = z.infer<typeof subscriptionUsageSchema>;
export const subscriptionConfigurationSchema = z.object({
  subscriptions: z.array(ownerSubscriptionSchema),
  usage: z.array(subscriptionUsageSchema),
});
export type OwnerSubscription = z.infer<typeof ownerSubscriptionSchema>;

export const subscriptionEntitlementGroupLabels: Record<string, string> = {
  audit: 'Lịch sử hoạt động',
  property: 'Cơ sở & phòng',
  booking: 'Lưu trú & đặt phòng',
  guest: 'Hồ sơ khách',
  staff: 'Nhân viên & ca làm',
  task: 'Công việc & buồng phòng',
  communication: 'Liên lạc',
  notification: 'Thông báo',
  configuration: 'Cấu hình vận hành',
  pricing: 'Giá & khuyến mãi',
  billing: 'Tài khoản lưu trú',
  finance: 'Thu chi & công nợ',
  inventory: 'Kho & dịch vụ',
  einvoice: 'Hóa đơn điện tử',
  reporting: 'Báo cáo',
  authorization: 'Phân quyền',
  analytic: 'Phân tích vận hành',
  chatbot: 'Trợ lý AI',
};
