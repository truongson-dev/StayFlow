import { describe, expect, it, vi } from 'vitest';
import {
  paymentQrFieldErrors,
  planDraftFieldErrors,
  subscriptionAssignmentFieldErrors,
  subscriptionSelectionFieldErrors,
  subscriptionSelectionServerField,
} from './field-errors';
import { ApiRequestError } from '@repo/shared/api';
import type { PlanDraft, SubscriptionAssignment } from './plan-actions';
import { subscriptionCapacityError, type SubscriptionSelection } from './selection-actions';
import { paymentQrSaveAction } from './subscription-actions';

const assignment: SubscriptionAssignment = {
  subscriptionId: null,
  expectedRevision: null,
  planCode: 'PRO',
  accommodationIds: ['hotel-1'],
  contractPropertyLimit: null,
  contractRoomLimit: null,
  contractStaffLimit: null,
  months: 1,
};
const selection: SubscriptionSelection = {
  subscriptionId: null,
  expectedRevision: null,
  planCode: 'BASE',
  optionCodes: [],
  accommodationIds: ['a'],
  months: 1,
};
const qr = (label: string, image: string) => paymentQrSaveAction({ label, image, expectedRevision: null });
const plan: PlanDraft = {
  code: 'ROOMS',
  expectedVersionId: null,
  name: 'Phòng',
  description: '',
  propertyLimit: 0,
  roomLimit: 0,
  staffLimit: 0,
  prices: [{ months: 1, amount: 100000 }],
  permissionCodes: [],
  available: true,
  kind: 'FEATURE',
  componentCodes: [],
};

describe('subscription field errors', () => {
  it('asks the owner for at least one covered hotel', () => {
    expect(subscriptionSelectionFieldErrors(selection)).toEqual({});
    expect(subscriptionSelectionFieldErrors({ ...selection, accommodationIds: [] })).toEqual({
      accommodationIds: { key: 'Chọn ít nhất một cơ sở dùng chung gói.' },
    });
  });

  it('asks the owner to pick a plan before a price is quoted, and puts it before the hotels', () => {
    expect(subscriptionSelectionFieldErrors({ ...selection, planCode: '' })).toEqual({
      planCode: { key: 'Chọn một gói để xem tổng giá.' },
    });
    expect(Object.keys(subscriptionSelectionFieldErrors({ ...selection, planCode: '', accommodationIds: [] }))).toEqual(
      ['planCode', 'accommodationIds'],
    );
  });

  it('needs a QR name and a readable image', () => {
    expect(paymentQrFieldErrors(qr('VCB', 'data:image/png;base64,AA'), false)).toEqual({});
    expect(Object.keys(paymentQrFieldErrors(qr(' ', ''), false))).toEqual(['label', 'image']);
    expect(paymentQrFieldErrors(qr('VCB', 'data:image/png;base64,AA'), true).image).toEqual({
      key: 'Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.',
    });
    expect(paymentQrFieldErrors(qr('VCB', 'data:image/png;base64,***'), false).image).toEqual({
      key: 'Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.',
    });
    expect(paymentQrFieldErrors(qr('a'.repeat(121), 'data:image/png;base64,AA'), false).label).toEqual({
      key: 'Tối đa {0} ký tự.',
      values: [120],
    });
  });

  it('reports a missing plan and hotels, on the owner while none is chosen', () => {
    const options = { owner: 'owner-1', planKnown: true };
    expect(subscriptionAssignmentFieldErrors(assignment, options)).toEqual({});
    expect(
      Object.keys(
        subscriptionAssignmentFieldErrors(
          { ...assignment, planCode: '', accommodationIds: [] },
          { owner: '', planKnown: false },
        ),
      ),
    ).toEqual(['owner', 'planCode']);
    expect(Object.keys(subscriptionAssignmentFieldErrors({ ...assignment, accommodationIds: [] }, options))).toEqual([
      'accommodationIds',
    ]);
    expect(
      Object.keys(
        subscriptionAssignmentFieldErrors(
          { ...assignment, contractPropertyLimit: 1, contractRoomLimit: null, contractStaffLimit: 5 },
          options,
        ),
      ),
    ).toEqual(['contractLimits']);
  });

  it('puts each plan refusal on the field where it is fixed', () => {
    expect(planDraftFieldErrors(plan)).toEqual({});
    expect(Object.keys(planDraftFieldErrors({ ...plan, name: ' ', code: 'x' }))).toEqual(['name', 'code']);
    expect(planDraftFieldErrors({ ...plan, prices: [] }).prices).toEqual({
      key: 'Nhập giá cho ít nhất một kỳ trước khi mở bán, hoặc tắt Đang cung cấp.',
    });
    expect(planDraftFieldErrors({ ...plan, kind: 'CAPACITY' }).limits).toEqual({
      key: 'Mức mở rộng cần tăng ít nhất một hạn mức và không cấp quyền.',
    });
  });

  it('places every schema refusal of each form on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const options = { owner: 'owner-1', planKnown: true };
    const assignments: SubscriptionAssignment[] = [
      { ...assignment, planCode: 'x' },
      { ...assignment, accommodationIds: [''] },
      { ...assignment, contractPropertyLimit: 0, contractRoomLimit: 1, contractStaffLimit: 1 },
    ];
    for (const draft of assignments)
      expect(Object.keys(subscriptionAssignmentFieldErrors(draft, options)).length).toBeGreaterThan(0);
    const plans: PlanDraft[] = [
      { ...plan, description: 'd'.repeat(501) },
      { ...plan, prices: [{ months: 1, amount: -1 }] },
      {
        ...plan,
        prices: [
          { months: 1, amount: 1 },
          { months: 1, amount: 2 },
        ],
      },
      { ...plan, kind: 'COMBO', propertyLimit: null },
      { ...plan, kind: 'COMBO', propertyLimit: 1, roomLimit: null },
      { ...plan, kind: 'CAPACITY', roomLimit: 0 },
      { ...plan, available: true, prices: [] },
      { ...plan, permissionCodes: Array.from({ length: 1001 }, (_, i) => `P${i}`) },
      { ...plan, kind: 'COMBO', componentCodes: Array.from({ length: 101 }, (_, i) => `C${i}`) },
    ];
    for (const draft of plans) expect(Object.keys(planDraftFieldErrors(draft)).length).toBeGreaterThan(0);
    expect(
      planDraftFieldErrors({
        ...plan,
        prices: [
          { months: 1, amount: 1 },
          { months: 1, amount: 2 },
        ],
      }).prices,
    ).toEqual({ key: 'Nhập giá nguyên, không âm (VND), mỗi kỳ một giá.' });
    expect(Object.keys(paymentQrFieldErrors(qr('', ''), false))).toEqual(['label', 'image']);
    expect(Object.keys(subscriptionSelectionFieldErrors({ ...selection, accommodationIds: [''] }))).toEqual([
      'accommodationIds',
    ]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('leaves unplaced only the refusals the editors cannot produce, and names them in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const options = { owner: 'owner-1', planKnown: true };
    expect(subscriptionAssignmentFieldErrors({ ...assignment, subscriptionId: 'sub-1' }, options)).toEqual({});
    expect(subscriptionAssignmentFieldErrors({ ...assignment, accommodationIds: ['a', 'a'] }, options)).toEqual({});
    expect(planDraftFieldErrors({ ...plan, roomLimit: 3 })).toEqual({});
    expect(planDraftFieldErrors({ ...plan, componentCodes: ['X'] })).toEqual({});
    expect(warn).toHaveBeenCalledTimes(4);
    warn.mockRestore();
  });
});

describe('subscriptionSelectionServerField', () => {
  const refused = (code: string) => new ApiRequestError({ kind: 'http', status: 409, code, message: 'refused' });
  it('puts only an empty place of the plan on the hotel field', () => {
    expect(
      subscriptionSelectionServerField(subscriptionCapacityError({ resource: 'coverage', used: 1, limit: 2 })),
    ).toBe('accommodationIds');
    expect(subscriptionSelectionServerField(refused('SUBSCRIPTION_COVERAGE_INCOMPLETE'))).toBe('accommodationIds');
    expect(
      subscriptionSelectionServerField(subscriptionCapacityError({ resource: 'rooms', used: 30, limit: 20 })),
    ).toBeUndefined();
    expect(subscriptionSelectionServerField(null)).toBeUndefined();
  });
});
