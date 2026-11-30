/**
 * Presentation shared by the PMS back office screens (cash book, debts, inventory, e-invoices). Labels are
 * Vietnamese catalog keys translated at render; unknown codes are shown as sent. Never a source of authorization.
 */
export const paymentMethodLabels: Readonly<Record<string, string>> = {
  CASH: 'Tiền mặt',
  CARD: 'Thẻ',
  BANK_TRANSFER: 'Chuyển khoản',
  EWALLET: 'Ví điện tử',
  OTA_COLLECT: 'OTA thu hộ',
  DIRECT_BILL: 'Công nợ trực tiếp',
};
export const actorTypeLabels: Readonly<Record<string, string>> = {
  OWNER: 'Chủ khách sạn',
  STAFF: 'Nhân viên',
  SYSTEM: 'Hệ thống',
};

/** Who recorded a line: the person's own name when known (staff or the hotel's Owner), else the actor kind. */
export function actorLabel(
  actor: { type: string; id: string } | null | undefined,
  staffNames: ReadonlyMap<string, string>,
  translate: (key: string) => string,
) {
  if (!actor) return '—';
  if ((actor.type === 'STAFF' || actor.type === 'OWNER') && staffNames.has(actor.id))
    return staffNames.get(actor.id) ?? '—';
  const label = actorTypeLabels[actor.type];
  return label ? translate(label) : actor.type;
}

/** A back office write is offered only while the hotel runs StayFlow PMS and the code is granted. */
export const canWrite = (native: boolean, can: (code: string) => boolean, code: string) => native && can(code);

/** One key per opened form: a retried submit of the same form repeats the key, so the server books it once. */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // getRandomValues is also available on origins where randomUUID is not exposed.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Actor id → display name, for resolving who recorded a back office line. Staff and Owner ids come from different
 * tables and are never shared, so one map names both; the Owner joins through `useActorNames`.
 */
export const staffNameMap = (staff: readonly { id: string; name: string }[]): ReadonlyMap<string, string> =>
  new Map(staff.map((member) => [member.id, member.name]));
export const withOwnerName = (
  names: ReadonlyMap<string, string>,
  owner: { id: string; name: string } | null,
): ReadonlyMap<string, string> => (owner?.name ? new Map(names).set(owner.id, owner.name) : names);
export const noStaffNames: ReadonlyMap<string, string> = new Map();

/** Vietnamese catalog keys of the finance debt kinds (receivable, payable). */
export const debtKindLabels: Readonly<Record<'AR' | 'AP', string>> = { AR: 'Phải thu', AP: 'Phải trả' };

/** Vietnamese catalog keys of the debt aging buckets (B94), the labels the report workbook writes too. */
export const agingBucketLabels: Readonly<Record<'current' | '1-30' | '31-60' | '61-90' | '90+', string>> = {
  current: 'Chưa đến hạn',
  '1-30': 'Quá hạn 1–30 ngày',
  '31-60': 'Quá hạn 31–60 ngày',
  '61-90': 'Quá hạn 61–90 ngày',
  '90+': 'Quá hạn trên 90 ngày',
};

/** Vietnamese catalog keys of the inventory codes shared by the stock screens. */
export const itemGroupLabels: Readonly<Record<string, string>> = {
  FNB: 'Ăn uống',
  MINIBAR: 'Minibar',
  SPA: 'Spa',
  LAUNDRY: 'Giặt ủi',
  TRANSPORT: 'Đưa đón',
  OTHER: 'Khác',
};
export const itemTypeLabels: Readonly<Record<string, string>> = { GOODS: 'Hàng hóa', SERVICE: 'Dịch vụ' };
export const documentTypeLabels: Readonly<Record<string, string>> = {
  IN: 'Phiếu nhập',
  OUT: 'Phiếu xuất',
  ADJUST: 'Phiếu điều chỉnh',
  STOCKTAKE: 'Phiếu kiểm kê',
};
/**
 * What a stock document does to stock, by type: the action that applies a draft (a receipt is "Nhập kho", an issue
 * "Xuất kho", an adjustment or a stocktake "Cập nhật tồn"), the confirm title and the status the draft and the
 * applied document show. A draft says stock has not moved yet; the backend `POSTED` code stays an internal name.
 */
type StockDocumentType = 'IN' | 'OUT' | 'ADJUST' | 'STOCKTAKE';
export const documentPostActionLabels: Readonly<Record<StockDocumentType, string>> = {
  IN: 'Nhập kho',
  OUT: 'Xuất kho',
  ADJUST: 'Cập nhật tồn',
  STOCKTAKE: 'Cập nhật tồn',
};
export const documentPostTitleLabels: Readonly<Record<StockDocumentType, string>> = {
  IN: 'Nhập kho phiếu {0}?',
  OUT: 'Xuất kho phiếu {0}?',
  ADJUST: 'Cập nhật tồn phiếu {0}?',
  STOCKTAKE: 'Cập nhật tồn phiếu {0}?',
};
const documentStatusLabels: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  IN: { DRAFT: 'Chưa nhập kho', POSTED: 'Đã nhập kho' },
  OUT: { DRAFT: 'Chưa xuất kho', POSTED: 'Đã xuất kho' },
  ADJUST: { DRAFT: 'Chưa cập nhật tồn', POSTED: 'Đã cập nhật tồn' },
  STOCKTAKE: { DRAFT: 'Chưa cập nhật tồn', POSTED: 'Đã cập nhật tồn' },
};
export const documentVoidLabel = 'Đã hủy';
/** The catalog key naming where a document of `type` stands; unknown codes are shown as sent. */
export const documentStatusLabel = (type: string, status: string) =>
  status === 'VOID' ? documentVoidLabel : (documentStatusLabels[type]?.[status] ?? status);
/** The status filter spans every type, so it names the step without the type's own verb. */
export const documentStatusFilterLabels: Readonly<Record<string, string>> = {
  DRAFT: 'Chưa xử lý',
  POSTED: 'Đã xử lý',
  VOID: documentVoidLabel,
};
