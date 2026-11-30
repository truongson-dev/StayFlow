// Display copy for the verified backend permission catalog (`<context>.<resource>.<action>`), never a source of
// grants. Translations of the copy live in the shared UI catalog that `useUiText` reads.
const resources: Record<string, string> = {
  'property.accommodation': 'Khách sạn',
  'property.floor': 'Tầng',
  'property.room_type': 'Hạng phòng',
  'property.room_status': 'Trạng thái phòng',
  'property.room': 'Phòng',
  'property.pms_sync': 'Đồng bộ PMS',
  'authorization.permission': 'Danh mục quyền',
  'authorization.staff_access': 'Quyền nhân viên',
  'authorization.change': 'Lịch sử thay đổi quyền',
  'authorization.delegation': 'Phạm vi ủy quyền',
  'reservation.reservation': 'Lưu trú',
  'reservation.qr': 'Mã QR lưu trú',
  'staff.account': 'Nhân viên',
  'staff.activity': 'Hoạt động nhân viên',
  'task.task': 'Công việc',
  'task.evidence': 'Bằng chứng hoàn thành',
  'communication.channel': 'Kênh trao đổi',
  'communication.message': 'Tin nhắn',
  'communication.voice': 'Kênh thoại',
  'configuration.business_policy': 'Cấu hình nghiệp vụ',
  'configuration.system_flag': 'Cấu hình hệ thống',
  'analytic.process': 'Quy trình vận hành',
  'guest.guest': 'Khách',
  'guest.identity': 'Giấy tờ khách',
  'guest.checkin_group': 'Nhóm khai trước',
  'pricing.rate': 'Giá phòng',
  'pricing.season': 'Giá mùa',
  'pricing.voucher': 'Mã giảm giá',
  'booking.booking': 'Đặt phòng',
  'booking.stay': 'Lượt ở',
  'billing.folio': 'Folio',
  'billing.payment': 'Thanh toán',
  'finance.cash_shift': 'Ca thu ngân',
  'finance.cash_entry': 'Phiếu thu chi',
  'finance.business_day': 'Ngày kế toán',
  'finance.debt': 'Công nợ',
  'inventory.supplier': 'Nhà cung cấp',
  'inventory.item': 'Hàng hóa',
  'inventory.document': 'Chứng từ kho',
  'inventory.service_order': 'Đơn dịch vụ',
  'einvoice.invoice': 'Hóa đơn điện tử',
  'einvoice.provider': 'Kết nối hóa đơn điện tử',
  'reporting.dashboard': 'Tổng quan',
  'reporting.report': 'Báo cáo',
  'reporting.night_audit': 'Kiểm toán đêm',
  'reporting.analytics': 'Phân tích',
  'audit.event': 'Nhật ký hoạt động',
  'chatbot.chat': 'Trợ lý AI',
};
export const actions: Record<string, string> = {
  replay: 'Gửi lại sự kiện bị từ chối',
  monitor: 'Theo dõi',
  onboard: 'Thiết lập ban đầu',
  realtime: 'Đồng bộ thời gian thực',
  read: 'Xem',
  create: 'Tạo',
  update: 'Cập nhật',
  delete: 'Xóa',
  suspend: 'Tạm ngưng',
  resume: 'Tiếp tục',
  generate: 'Tạo',
  claim: 'Nhận',
  assign: 'Phân công',
  complete: 'Hoàn thành',
  manage: 'Quản lý',
  send: 'Gửi',
  edit: 'Chỉnh sửa',
  use: 'Sử dụng',
  cancel: 'Hủy',
  check_in: 'Nhận phòng',
  check_out: 'Trả phòng',
  adjust: 'Điều chỉnh',
  refund: 'Hoàn tiền',
  reverse_check_in: 'Hủy nhận phòng',
  transfer_receivable: 'Chuyển công nợ',
  open: 'Mở',
  close: 'Đóng',
  void: 'Hủy phiếu',
  settle: 'Tất toán',
  post: 'Xử lý phiếu',
  issue: 'Phát hành',
  export: 'Xuất file',
};

/**
 * Resource and action names are Vietnamese source copy translated through `useUiText`, so a grant
 * reads the same in every application. An unknown code reads as `fallback` (the backend's own name when the
 * caller has it), else as the code itself, rather than hiding a grant.
 */
export function permissionLabel(code: string, translate: (label: string) => string, fallback: string = code): string {
  const { resource, action } = permissionPresentation(code);
  return resources[resourceOf(code)] && actions[actionOf(code)]
    ? `${translate(resource)}: ${translate(action)}`
    : fallback;
}

export const actionOf = (code: string) => code.slice(code.lastIndexOf('.') + 1);
export const resourceOf = (code: string) => code.slice(0, Math.max(0, code.lastIndexOf('.')));

/** UI labels only; unknown codes remain visible and never change authorization. */
export function permissionPresentation(code: string): { resource: string; action: string } {
  const action = actionOf(code);
  const resource = resourceOf(code);
  return { resource: resources[resource] ?? resource, action: actions[action] ?? action };
}

/** One resource of the permission catalog with the grants a caller holds or may pick in it. */
export interface PermissionGroup<T extends { code: string }> {
  /** The resource's display copy (Vietnamese source text); an unknown resource keeps its code. */
  resource: string;
  members: T[];
}

/** Presentation grouping by resource, keeping the order given; never a source of grants. */
export function groupPermissionsByResource<T extends { code: string }>(items: readonly T[]): PermissionGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const { resource } = permissionPresentation(item.code);
    groups.set(resource, [...(groups.get(resource) ?? []), item]);
  }
  return [...groups].map(([resource, members]) => ({ resource, members }));
}
