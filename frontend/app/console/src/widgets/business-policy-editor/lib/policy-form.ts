import { groupMoneyDraft } from '@di/ui';
import {
  businessPolicyValueSchemas,
  cashShiftModes,
  einvoiceIssueModes,
  einvoiceProviderModes,
  einvoiceProviders,
  type BusinessPolicyKey,
  type BusinessPolicyValue,
} from '@repo/entities/configuration';
import { parseMoney } from '@repo/shared/lib';

/** Labels and option labels are Vietnamese catalog keys; the widget translates them at render. */
type Choice = { value: string; label: string };
export type PolicyField =
  | { name: string; label: string; kind: 'time' | 'text' }
  /** A whole number; `unit` (`phút`, `giờ`, `ngày`, `%`) sits after the digits instead of in the label. */
  | { name: string; label: string; kind: 'number'; unit: string }
  /** Whole VND, typed grouped by thousands (`100.000`) with the `₫` sign beside it. */
  | { name: string; label: string; kind: 'money' }
  | { name: string; label: string; kind: 'boolean' }
  | { name: string; label: string; kind: 'choice'; options: readonly Choice[] };
/** `task.sla` keeps its Mobile/Extension editor; the Console edits the PMS policies. */
export type EditablePolicyKey = Exclude<BusinessPolicyKey, 'task.sla'>;
export type PolicySection = {
  key: EditablePolicyKey;
  title: string;
  description: string;
  fields: PolicyField[];
  groups?: readonly { title: string; fields: readonly string[] }[];
};
export type PolicyDraft = Record<string, string | boolean>;

const number = (name: string, label: string, unit: string): PolicyField => ({ name, label, kind: 'number', unit });
const money = (name: string, label: string): PolicyField => ({ name, label, kind: 'money' });
const text = (name: string, label: string): PolicyField => ({ name, label, kind: 'text' });
const flag = (name: string, label: string): PolicyField => ({ name, label, kind: 'boolean' });
const choice = (name: string, label: string, options: readonly Choice[]): PolicyField => ({
  name,
  label,
  kind: 'choice',
  options,
});
const cashShiftLabels: Record<(typeof cashShiftModes)[number], string> = {
  OFF: 'Không dùng ca thu ngân',
  DAILY: 'Một ca mỗi ngày',
  HANDOVER: 'Nhiều ca, bàn giao đếm tiền',
};
const issueModeLabels: Record<(typeof einvoiceIssueModes)[number], string> = {
  MANUAL_DRAFT: 'Lập nháp, phát hành thủ công',
  PROVIDER_API: 'Phát hành qua nhà cung cấp',
};
const providerModeLabels: Record<(typeof einvoiceProviderModes)[number], string> = {
  SANDBOX: 'Thử nghiệm',
  PRODUCTION: 'Chính thức',
};

// Catalog order of the backend; money is VND and the surcharge tiers are hours after the scheduled check-out.
export const policySections: readonly PolicySection[] = [
  {
    key: 'task.processing_sla',
    title: 'Thời hạn xử lý công việc',
    description:
      'Tính từ lần nhận hoặc giao việc đầu tiên, không đặt lại khi bàn giao hay trả việc. Thay đổi chỉ áp dụng cho việc chưa được nhận. Tối đa 7 ngày.',
    fields: [
      number('reminderMinutes', 'Nhắc xử lý sau', 'phút'),
      number('escalationMinutes', 'Báo quá hạn sau', 'phút'),
    ],
  },
  {
    key: 'task.manager_alerts',
    title: 'Người nhận cảnh báo điều phối',
    description: 'Có thể báo thêm quản lý ngoài ca. Không thay đổi quyền điều phối hoặc điều kiện nhận việc.',
    fields: [
      choice('mode', 'Phạm vi cảnh báo', [
        { value: 'ON_DUTY', label: 'Chỉ người đang trong ca' },
        { value: 'ALL_ACTIVE_MANAGERS', label: 'Thêm quản lý đang hoạt động ngoài ca' },
      ]),
    ],
  },
  {
    key: 'task.housekeeping',
    title: 'Lịch dọn và kiểm tra sau dọn',
    description:
      'Lập lịch theo ngày khách đang ở, ưu tiên dọn trả phòng. Kiểm tra sau dọn tách biệt với kiểm phòng trước checkout. Cần quản lý đủ quyền để bật kiểm tra; người dọn không tự kiểm tra phòng mình.',
    fields: [
      flag('scheduled', 'Tự lập lịch dọn khách đang ở'),
      number('intervalDays', 'Dọn định kỳ mỗi', 'ngày'),
      { name: 'serviceAt', label: 'Giờ bắt đầu dọn theo giờ khách sạn', kind: 'time' },
      flag('inspectionRequired', 'Yêu cầu kiểm tra sau dọn trước khi bán phòng'),
    ],
  },
  {
    key: 'stay.check_in_out',
    title: 'Giờ nhận và trả phòng',
    description: 'Giờ chuẩn để tính nhận sớm và trả muộn.',
    fields: [
      { name: 'checkIn', label: 'Giờ nhận phòng', kind: 'time' },
      { name: 'checkOut', label: 'Giờ trả phòng', kind: 'time' },
    ],
  },
  {
    key: 'stay.overnight',
    title: 'Khung giờ qua đêm',
    description: 'Giá qua đêm chỉ bán cho một đêm trong khung này; trả phòng sau giờ kết thúc phải tính theo ngày.',
    fields: [
      { name: 'start', label: 'Nhận phòng qua đêm từ', kind: 'time' },
      { name: 'end', label: 'Trả phòng qua đêm trước (hôm sau)', kind: 'time' },
    ],
  },
  {
    key: 'stay.surcharge',
    title: 'Phụ thu nhận sớm, trả muộn',
    description: 'Nửa ngày phải bắt đầu trước cả ngày; cả ngày không muộn hơn mốc bắt buộc gia hạn.',
    fields: [
      money('earlyCheckInPerHour', 'Nhận sớm mỗi giờ'),
      money('lateCheckOutPerHour', 'Trả muộn mỗi giờ'),
      number('graceMinutes', 'Miễn phụ thu trong', 'phút'),
      number('roundingBlockMinutes', 'Làm tròn theo khối', 'phút'),
      number('halfDayAfterHours', 'Tính nửa ngày sau', 'giờ'),
      number('fullDayAfterHours', 'Tính cả ngày sau', 'giờ'),
      number('extensionRequiredAfterHours', 'Tính đêm ở thêm sau', 'giờ'),
      number('halfDayPercent', 'Nửa ngày theo giá phòng', '%'),
      number('fullDayPercent', 'Cả ngày theo giá phòng', '%'),
      flag('autoApplyToFolio', 'Tự động ghi phụ thu vào folio'),
    ],
  },
  {
    key: 'booking.hold',
    title: 'Giữ chỗ đặt phòng',
    description:
      'Thời gian giữ chỗ tạm. Khách chưa đến được đánh dấu không đến lúc chốt ngày làm việc (mục Ca thu ngân).',
    fields: [number('holdMinutes', 'Giữ chỗ tạm trong', 'phút')],
  },
  {
    key: 'booking.deposit',
    title: 'Tiền cọc',
    description:
      'Mức đề nghị theo tiền phòng của từng phòng, không tính dịch vụ. Chỉ để gợi ý: thiếu cọc vẫn nhận phòng được. Khi tắt, form đặt phòng ẩn phần Tiền cọc; vẫn thu trước được và khách không đến vẫn giữ khoản đã thu.',
    fields: [flag('enabled', 'Đề nghị đặt cọc'), number('percent', 'Tiền cọc đề nghị', '%')],
  },
  {
    key: 'tax.vat',
    title: 'Thuế VAT',
    description: 'Thuế suất áp dụng cho hóa đơn của khách sạn.',
    fields: [flag('enabled', 'Áp dụng VAT'), number('percent', 'Thuế suất', '%')],
  },
  {
    key: 'finance.cash_shift_mode',
    title: 'Ca thu ngân',
    description:
      'Cách mở và chốt ca tiền mặt tại quầy. Giờ chốt ngày làm việc (trước 12:00 trưa hôm sau) khép ngày: ca làm qua nửa đêm chỉ quá hạn sau giờ này, và khách đến trong ngày chưa nhận phòng được đánh dấu không đến.',
    fields: [
      choice(
        'mode',
        'Chế độ ca thu ngân',
        cashShiftModes.map((value) => ({ value, label: cashShiftLabels[value] })),
      ),
      { name: 'businessDayClosesAt', label: 'Giờ chốt ngày làm việc', kind: 'time' },
    ],
  },
  {
    key: 'einvoice.config',
    title: 'Hóa đơn điện tử',
    description: 'Thông tin người bán in trên hóa đơn; để trống nếu chưa cấu hình.',
    groups: [
      { title: 'Cách phát hành', fields: ['issueMode', 'provider', 'providerMode', 'serial', 'template'] },
      {
        title: 'Thông tin người bán',
        fields: ['sellerName', 'sellerTaxCode', 'sellerAddress', 'sellerPhone', 'sellerEmail'],
      },
      { title: 'Thanh toán', fields: ['sellerBankName', 'sellerBankAccount'] },
    ],
    fields: [
      choice(
        'issueMode',
        'Cách phát hành',
        einvoiceIssueModes.map((value) => ({ value, label: issueModeLabels[value] })),
      ),
      choice('provider', 'Nhà cung cấp', [
        { value: '', label: 'Chưa chọn' },
        ...einvoiceProviders.map((value) => ({ value, label: value })),
      ]),
      choice(
        'providerMode',
        'Môi trường nhà cung cấp',
        einvoiceProviderModes.map((value) => ({ value, label: providerModeLabels[value] })),
      ),
      text('sellerName', 'Tên người bán'),
      text('sellerTaxCode', 'Mã số thuế'),
      text('sellerAddress', 'Địa chỉ người bán'),
      text('sellerPhone', 'Điện thoại người bán'),
      text('sellerEmail', 'Email người bán'),
      text('sellerBankAccount', 'Số tài khoản'),
      text('sellerBankName', 'Ngân hàng'),
      text('serial', 'Ký hiệu hóa đơn'),
      text('template', 'Mẫu số hóa đơn'),
    ],
  },
  {
    key: 'guest.identity_retention',
    title: 'Lưu giấy tờ khách',
    description: 'Dữ liệu cá nhân được xóa ngay khi trả phòng. Chỉ cấu hình thời hạn khai báo chưa dùng.',
    fields: [number('unusedDeclarationDays', 'Xóa khai báo chưa dùng sau', 'ngày')],
  },
];

/**
 * Form text of a stored or default value; a null provider becomes the empty choice. Money is grouped the way
 * [locale] writes it (`100.000` in vi), as `MoneyInput` shows it while typing.
 */
export function draftOf(section: PolicySection, value: Record<string, unknown>, locale: string): PolicyDraft {
  const draft = Object.fromEntries(
    section.fields.map((field) => {
      const current = value[field.name];
      if (field.kind === 'boolean') return [field.name, current === true];
      if (current == null) return [field.name, ''];
      return [field.name, field.kind === 'money' ? groupMoneyDraft(String(current), locale) : String(current)];
    }),
  );
  // The old setting remains required by the policy transport but no longer controls checkout deletion.
  if (section.key === 'guest.identity_retention') draft.purgeAfterCheckoutHours = String(value.purgeAfterCheckoutHours);
  return draft;
}

/**
 * Builds the exact value shape the backend expects (it coerces nothing) and checks it with the entity schema.
 * Numbers must be whole digits, money may carry grouping separators; text is trimmed; the empty provider choice is
 * sent as null.
 */
export function valueOf<K extends EditablePolicyKey>(
  section: PolicySection & { key: K },
  draft: PolicyDraft,
): BusinessPolicyValue<K> | null {
  const parsed = businessPolicyValueSchemas[section.key].safeParse(rawValueOf(section, draft));
  return parsed.success ? (parsed.data as BusinessPolicyValue<K>) : null;
}

/** The value as `valueOf` sends it, before the entity schema checks it (for the field problems of the form). */
export function rawValueOf(section: PolicySection, draft: PolicyDraft): Record<string, unknown> {
  const raw: Record<string, unknown> = Object.fromEntries(
    section.fields.map((field) => {
      const current = draft[field.name];
      if (field.kind === 'boolean') return [field.name, current === true];
      const entered = typeof current === 'string' ? current.trim() : '';
      if (field.kind === 'number') return [field.name, /^\d+$/.test(entered) ? Number(entered) : Number.NaN];
      if (field.kind === 'money') return [field.name, parseMoney(entered) ?? Number.NaN];
      if (field.kind === 'choice' && entered === '') return [field.name, null];
      return [field.name, entered];
    }),
  );
  if (section.key === 'guest.identity_retention') raw.purgeAfterCheckoutHours = Number(draft.purgeAfterCheckoutHours);
  return raw;
}

/**
 * True when the form differs from the value it was opened with, i.e. the section has unsaved changes. Money compares
 * by amount, so `100.000` typed in Vietnamese still equals a baseline regrouped as `100,000` after a language switch.
 */
export function draftChanged(section: PolicySection, draft: PolicyDraft, baseline: PolicyDraft): boolean {
  const money = new Set(section.fields.flatMap((field) => (field.kind === 'money' ? [field.name] : [])));
  const names = new Set([...Object.keys(draft), ...Object.keys(baseline)]);
  return [...names].some((name) => {
    const current = draft[name];
    const original = baseline[name];
    if (typeof current !== 'string' || typeof original !== 'string') return current !== original;
    return money.has(name) ? parseMoney(current) !== parseMoney(original) : current.trim() !== original.trim();
  });
}
