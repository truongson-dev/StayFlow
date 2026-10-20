import { apiErrorCode } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { textFieldCopy, zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import {
  planDraftSchema,
  planRefusal,
  subscriptionAssignmentSchema,
  type PlanDraft,
  type SubscriptionAssignment,
} from './plan-actions';
import { subscriptionSelectionSchema, type SubscriptionSelection } from './selection-actions';
import { paymentQrActionSchema, type PaymentQrAction } from './subscription-actions';

const coverageRequired: Message = { key: 'Chọn ít nhất một cơ sở dùng chung gói.' };

/** The owner's package configurator: a quote needs a plan for sale and the covered hotels. */
export const subscriptionSelectionFieldOrder = ['planCode', 'accommodationIds'] as const;
export type SubscriptionSelectionField = (typeof subscriptionSelectionFieldOrder)[number];

/** Why `subscriptionSelectionSchema` refuses the selection the configurator quotes, by field. */
export function subscriptionSelectionFieldErrors(
  selection: SubscriptionSelection,
): FieldErrors<SubscriptionSelectionField> {
  return zodFieldErrors(subscriptionSelectionSchema.safeParse(selection).error, subscriptionSelectionFieldOrder, {
    planCode: { key: 'Chọn một gói để xem tổng giá.' },
    accommodationIds: coverageRequired,
  });
}

/** The field a refused purchase names: an empty place of the plan is fixed by choosing the missing hotels. */
export function subscriptionSelectionServerField(error: unknown): SubscriptionSelectionField | undefined {
  return apiErrorCode(error) === 'SUBSCRIPTION_COVERAGE_INCOMPLETE' ? 'accommodationIds' : undefined;
}

/** The payment QR editor fields in visual order. */
export const paymentQrFieldOrder = ['label', 'image'] as const;
export type PaymentQrField = (typeof paymentQrFieldOrder)[number];

/**
 * Why `paymentQrActionSchema` refuses the QR the editor saves (`paymentQrSaveAction`), by field, plus `fileError`: the
 * last picked file could not be read as a QR image, which the schema never sees because nothing is sent for it.
 */
export function paymentQrFieldErrors(save: PaymentQrAction, fileError: boolean): FieldErrors<PaymentQrField> {
  const errors = zodFieldErrors(
    paymentQrActionSchema.safeParse(save).error,
    paymentQrFieldOrder,
    {
      label: textFieldCopy({ key: 'Nhập tên hiển thị của QR.' }),
      image: (issue) =>
        issue.code === 'too_small'
          ? { key: 'Chọn ảnh QR PNG hoặc JPEG.' }
          : { key: 'Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.' },
    },
    // The request carries the image as `imageBase64`; the revision comes from the saved QR, never from the editor.
    (path) => (path[0] === 'label' ? 'label' : path[0] === 'imageBase64' ? 'image' : undefined),
  );
  if (fileError) errors.image = { key: 'Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.' };
  return errors;
}

/** The Admin's assignment editor fields in visual order; `contractLimits` are the three contract steppers. */
export const subscriptionAssignmentFieldOrder = ['owner', 'planCode', 'accommodationIds', 'contractLimits'] as const;
export type SubscriptionAssignmentField = (typeof subscriptionAssignmentFieldOrder)[number];

const assignmentPath: Partial<Record<PropertyKey, SubscriptionAssignmentField>> = {
  planCode: 'planCode',
  accommodationIds: 'accommodationIds',
  contractPropertyLimit: 'contractLimits',
  contractRoomLimit: 'contractLimits',
  contractStaffLimit: 'contractLimits',
};

/**
 * Why `subscriptionAssignmentSchema` refuses an assignment draft, by field, plus `planKnown`: the chosen code is a plan
 * of the catalog, which the schema cannot know. The hotels can only be chosen once an owner is, so missing hotels
 * without an owner are reported on the owner.
 */
export function subscriptionAssignmentFieldErrors(
  draft: SubscriptionAssignment,
  { owner, planKnown }: { owner: string; planKnown: boolean },
): FieldErrors<SubscriptionAssignmentField> {
  const errors = zodFieldErrors(
    subscriptionAssignmentSchema.safeParse(draft).error,
    subscriptionAssignmentFieldOrder,
    {
      owner: { key: 'Chọn chủ cơ sở.' },
      planCode: { key: 'Chọn gói để gán.' },
      accommodationIds: coverageRequired,
      contractLimits: { key: 'Nhập đủ hạn mức hợp đồng, mỗi giá trị từ 1 đến 100000.' },
    },
    // Unplaced on purpose: the revision pair comes from the Owner's saved subscription, the hotel checkboxes cannot pick
    // a hotel twice and the term selector always holds a valid month count, so the editor cannot produce these
    // form-level refusals.
    (path) => {
      const field = path[0] === undefined ? undefined : assignmentPath[path[0]];
      return field === 'accommodationIds' && !owner ? 'owner' : field;
    },
  );
  if (!planKnown) errors.planCode ??= { key: 'Chọn gói để gán.' };
  return errors;
}

/** The Admin's plan editor fields in visual order; `limits` are the three limit steppers. */
export const planDraftFieldOrder = [
  'kind',
  'name',
  'code',
  'description',
  'prices',
  'limits',
  'componentCodes',
  'permissionCodes',
] as const;
export type PlanDraftField = (typeof planDraftFieldOrder)[number];

const planPath: Partial<Record<PropertyKey, PlanDraftField>> = {
  kind: 'kind',
  name: 'name',
  code: 'code',
  description: 'description',
  prices: 'prices',
  propertyLimit: 'limits',
  roomLimit: 'limits',
  staffLimit: 'limits',
  componentCodes: 'componentCodes',
  permissionCodes: 'permissionCodes',
};
const planCopy: FieldErrorCopy<PlanDraftField> = {
  kind: { key: 'Loại mục này không dùng được với cấu hình hiện tại. Chọn lại loại mục.' },
  name: { key: 'Nhập tên gói, tối đa 120 ký tự.' },
  code: { key: 'Mã gói 2–40 ký tự: bắt đầu bằng chữ in hoa, chỉ gồm A–Z, 0–9 hoặc _.' },
  description: { key: 'Mô tả tối đa 500 ký tự.' },
  prices: (issue) =>
    issue.message === planRefusal.unpriced
      ? { key: 'Nhập giá cho ít nhất một kỳ trước khi mở bán, hoặc tắt Đang cung cấp.' }
      : { key: 'Nhập giá nguyên, không âm (VND), mỗi kỳ một giá.' },
  limits: (issue) =>
    issue.message === planRefusal.capacityLimits
      ? { key: 'Mức mở rộng cần tăng ít nhất một hạn mức và không cấp quyền.' }
      : { key: 'Nhập đủ ba hạn mức, mỗi giá trị nguyên từ 0 đến 100000.' },
  componentCodes: { key: 'Combo có tối đa 100 cụm.' },
  permissionCodes: { key: 'Gói có tối đa 1000 quyền.' },
};

/**
 * Why `planDraftSchema` refuses a plan draft: every refusal on the field where it is fixed. Unplaced on purpose,
 * because the editor cannot produce them: the version (from the saved plan) and the offering switch (a boolean) have no
 * field, and the kind rules (contract only for a combo, a feature changes no limit, only a combo has components) hold
 * by construction, since choosing a kind resets the limits and components and the contract switch and the component
 * list are shown for a combo only.
 */
export function planDraftFieldErrors(draft: PlanDraft): FieldErrors<PlanDraftField> {
  return zodFieldErrors(planDraftSchema.safeParse(draft).error, planDraftFieldOrder, planCopy, (path) =>
    path[0] === undefined ? undefined : planPath[path[0]],
  );
}
