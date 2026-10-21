import type { ProcessMapNode } from '../model/process-map';

/**
 * What a step does, read from its BPMN type and name so a reader recognises it at a glance. BPMN carries no icon; each
 * application draws its own picture for a kind, and an unknown step falls back to who does it (a person or the system).
 */
export type ProcessStepKind =
  | 'system'
  | 'handover'
  | 'assign'
  | 'room'
  | 'clean'
  | 'approve'
  | 'verify'
  | 'edit'
  | 'qr'
  | 'form'
  | 'guests'
  | 'route'
  | 'app'
  | 'request'
  | 'payment'
  | 'checkout'
  | 'checkin'
  | 'person';

// `\b` only knows ASCII letters, so a Vietnamese word is bounded by any non-letter instead.
export const words = (...list: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}])`, 'u');
/**
 * First match wins, so the more specific action ("gán … phòng") comes before the object it acts on ("phòng"), and a
 * step that only mentions its process ("… check-in") is named by what it does.
 */
const rules: readonly [ProcessStepKind, RegExp][] = [
  ['handover', words('cấp', 'bàn giao', 'giao chìa', 'chìa khóa', 'trao')],
  ['assign', words('gán', 'phân phòng', 'xếp phòng')],
  ['clean', words('dọn', 'vệ sinh', 'buồng phòng', 'giặt')],
  ['approve', words('xác nhận', 'approve', 'phê duyệt', 'duyệt', 'hoàn tất')],
  // A comparison that mentions the booking ("… thông tin đặt phòng") is still a check, not the room.
  ['verify', words('đối sánh', 'đối chiếu', 'xác minh')],
  ['room', words('phòng')],
  ['verify', words('kiểm tra')],
  ['edit', words('sửa', 'chỉnh', 'cập nhật')],
  ['qr', words('qr', 'quét', 'mã check-in')],
  ['app', words('pwa', 'ứng dụng', 'app', 'truy cập')],
  ['form', words('khai báo', 'nhập', 'điền', 'đăng ký', 'thông tin')],
  ['guests', words('người đi cùng', 'thêm người', 'khách đi cùng')],
  ['route', words('phân loại', 'phân luồng', 'chuyển')],
  ['request', words('yêu cầu', 'dịch vụ')],
  ['payment', words('thanh toán', 'hóa đơn', 'thu tiền', 'phí')],
  ['checkout', words('trả phòng', 'check-out', 'checkout')],
  ['checkin', words('nhận phòng', 'check-in', 'checkin')],
];

export function processStepKind(node: Pick<ProcessMapNode, 'type' | 'name'>): ProcessStepKind {
  if (/^(service|script|businessRule|send)Task$/.test(node.type)) return 'system';
  const name = (node.name ?? '').normalize('NFC').toLowerCase();
  return rules.find(([, pattern]) => pattern.test(name))?.[0] ?? 'person';
}

/** Who works a BPMN lane, read from its name, so each application can draw the lane's people. */
export type ProcessLaneKind = 'guest' | 'reception' | 'housekeeping';
const laneRules: readonly [ProcessLaneKind, RegExp][] = [
  ['housekeeping', words('buồng phòng', 'buồng', 'housekeeping', 'dọn phòng')],
  ['reception', words('lễ tân', 'quầy', 'reception')],
  ['guest', words('khách', 'guest')],
];
export function processLaneKind(name: string | null): ProcessLaneKind | null {
  const text = (name ?? '').normalize('NFC').toLowerCase();
  return laneRules.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
