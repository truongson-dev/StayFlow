import type { Translate } from '@repo/shared/i18n';
import type { AdminTemplate } from '../model/admin-access.schema';

// Source: the Authorization reference catalog and Agency role presets in V0_1_11.
const permissions: ReadonlyMap<string, string> = new Map(
  Object.entries({
    'admin.communication.read': 'Xem trao đổi nội bộ Agency',
    'admin.communication.send': 'Gửi tin nhắn nội bộ Agency',
    'admin.agency.read': 'Xem đối tác',
    'admin.agency.create': 'Tạo đối tác',
    'admin.agency.update': 'Sửa đối tác',
    'admin.agency.status': 'Khóa, chuyển giao và mở khóa đối tác',
    'admin.client.assign': 'Phân công tư vấn và chăm sóc khách hàng',
    'admin.client.read': 'Xem khách hàng',
    'admin.client.create': 'Tạo khách sạn',
    'admin.client.update': 'Sửa thông tin khách sạn',
    'admin.client.status': 'Đổi trạng thái khách sạn',
    'admin.subscription.request': 'Duyệt yêu cầu gói StayFlow',
    'admin.ticket.read': 'Xem yêu cầu hỗ trợ',
    'admin.ticket.reply': 'Phản hồi và đính kèm',
    'admin.ticket.status': 'Tiếp nhận và hoàn thành yêu cầu hỗ trợ',
    'admin.ticket.transfer': 'Chuyển bên xử lý yêu cầu hỗ trợ',
    'admin.trial.read': 'Xem đăng ký dùng thử',
    'admin.trial.claim': 'Nhận đăng ký dùng thử',
    'admin.trial.status': 'Hoàn thành, hủy và trả lại đăng ký dùng thử',
    'admin.permission.read': 'Xem danh mục quyền',
    'admin.access.read': 'Xem quyền tài khoản',
    'admin.access.update': 'Cấp và thu hồi quyền',
    'admin.access.history': 'Xem lịch sử phân quyền',
    'admin.template.read': 'Xem mẫu quyền',
    'admin.template.update': 'Quản lý mẫu quyền',
  }),
);
const domains: ReadonlyMap<string, string> = new Map(
  Object.entries({
    Agency: 'Đối tác',
    'Trao đổi Agency': 'Trao đổi Agency',
    'Khách hàng': 'Khách hàng',
    'Hỗ trợ': 'Hỗ trợ',
    'Dùng thử': 'Dùng thử',
    'Phân quyền': 'Phân quyền',
  }),
);
const templates: ReadonlyMap<string, { name: string; label: string; description: string }> = new Map(
  Object.entries({
    AGENCY_ADMINISTRATOR: {
      name: 'Quản trị Agency',
      label: 'Quản trị Agency',
      description: 'Quản lý đội ngũ, khách hàng và phân quyền trong Agency',
    },
    AGENCY_CONSULTANT: {
      name: 'Tư vấn',
      label: 'Tư vấn',
      description: 'Tư vấn, tiếp nhận dùng thử và quản lý khách hàng được giao',
    },
    AGENCY_CUSTOMER_CARE: {
      name: 'Chăm sóc khách hàng',
      label: 'Chăm sóc khách hàng',
      description: 'Hỗ trợ và chăm sóc khách hàng được giao',
    },
    AGENCY_STANDARD: {
      name: 'Agency tiêu chuẩn',
      label: 'Đối tác tiêu chuẩn',
      description: 'Quản lý khách hàng và hỗ trợ',
    },
    AGENCY_SUPPORT: {
      name: 'Chăm sóc khách hàng',
      label: 'Chăm sóc khách hàng',
      description: 'Xem khách hàng và xử lý ticket',
    },
    AGENCY_READ_ONLY: { name: 'Chỉ xem', label: 'Chỉ xem', description: 'Xem khách hàng và ticket' },
  }),
);

/** Unknown catalog entries remain readable under the backend's name. */
export function adminPermissionLabel(code: string, translate: Translate, fallback = code): string {
  const key = permissions.get(code);
  return key ? translate(key) : fallback;
}
export function adminPermissionGroupLabel(domain: string, translate: Translate): string {
  const key = domains.get(domain);
  return key ? translate(key) : domain;
}

/** Translate untouched reference text only; an administrator's edits remain exactly as entered. */
export function adminTemplateLabel(template: Pick<AdminTemplate, 'code' | 'name'>, translate: Translate): string {
  const preset = templates.get(template.code);
  return preset && template.name === preset.name ? translate(preset.label) : template.name;
}
export function adminTemplateDescription(
  template: Pick<AdminTemplate, 'code' | 'description'>,
  translate: Translate,
): string {
  const preset = templates.get(template.code);
  return preset && template.description === preset.description
    ? translate(preset.description)
    : (template.description ?? '');
}
