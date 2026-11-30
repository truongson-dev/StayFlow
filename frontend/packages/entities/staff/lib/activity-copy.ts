import type { Message } from '@repo/shared/i18n';
import type { StaffActivity } from '../model/staff.schema';

type Activity = Pick<StaffActivity, 'action'> & { details?: Readonly<Record<string, string>> };

// Whole phrases, not a verb + object composition: word order differs per language and nested
// messages are not translated by every app. Sources: staff WorkShift services, property
// CatalogWorkflow (FLOOR/ROOM_TYPE/ROOM_STATUS/ROOM × create/update/delete/activate), booking
// reservation services, communication channel/voice services and the task history merged by
// features/view-staff-activity (`task.task.<TaskActivity.action>` plus `task.task.assigned`).
const labels: ReadonlyMap<string, Message> = new Map(
  Object.entries({
    WORK_SHIFT_STARTED: { key: 'Bắt đầu ca làm việc' },
    WORK_SHIFT_STOPPED: { key: 'Kết thúc ca làm việc' },
    WORK_SHIFT_EXPIRED: { key: 'Hết thời gian ca làm việc' },
    WORK_SHIFT_EXTENDED: { key: 'Tăng ca' },
    'staff.account.create': { key: 'Tạo tài khoản nhân viên' },
    'staff.account.update': { key: 'Cập nhật tài khoản nhân viên' },
    'property.accommodation.update': { key: 'Cập nhật khách sạn' },
    'property.floor.create': { key: 'Tạo tầng' },
    'property.floor.update': { key: 'Cập nhật tầng' },
    'property.floor.delete': { key: 'Xóa tầng' },
    'property.floor.activate': { key: 'Kích hoạt lại tầng' },
    'property.room_type.create': { key: 'Tạo loại phòng' },
    'property.room_type.update': { key: 'Cập nhật loại phòng' },
    'property.room_type.delete': { key: 'Xóa loại phòng' },
    'property.room_type.activate': { key: 'Kích hoạt lại loại phòng' },
    'property.room_status.create': { key: 'Tạo trạng thái phòng' },
    'property.room_status.update': { key: 'Cập nhật trạng thái phòng' },
    'property.room_status.delete': { key: 'Xóa trạng thái phòng' },
    'property.room_status.activate': { key: 'Kích hoạt lại trạng thái phòng' },
    'property.room.create': { key: 'Tạo phòng' },
    'property.room.update': { key: 'Cập nhật phòng' },
    'property.room.delete': { key: 'Xóa phòng' },
    'property.room.activate': { key: 'Kích hoạt lại phòng' },
    'reservation.qr.generate': { key: 'Tạo mã QR lưu trú' },
    'communication.channel.create': { key: 'Tạo kênh trao đổi' },
    'communication.channel.update': { key: 'Cập nhật kênh trao đổi' },
    'communication.channel.archive': { key: 'Lưu trữ kênh trao đổi' },
    'communication.voice.open': { key: 'Mở kênh thoại' },
    'communication.voice.close': { key: 'Đóng kênh thoại' },
    'task.task.created': { key: 'Tạo công việc' },
    'task.task.edited': { key: 'Chỉnh sửa công việc' },
    'task.task.claim': { key: 'Nhận công việc' },
    'task.task.assign': { key: 'Phân công công việc' },
    'task.task.assigned': { key: 'Được phân công công việc' },
    'task.task.reassign': { key: 'Chuyển công việc' },
    'task.task.complete': { key: 'Hoàn thành công việc' },
    'task.task.cancel': { key: 'Khách hủy công việc' },
    'task.task.withdraw': { key: 'Hủy công việc' },
    'task.task.escalated': { key: 'Chuyển công việc cho lễ tân' },
    'task.task.reminded': { key: 'Được nhắc nhận công việc' },
    'task.task.release': { key: 'Trả công việc' },
  }),
);
/** `reservation.reservation.update` is one action for three operations, told apart by `details.operation`. */
const reservationLabels: ReadonlyMap<string | undefined, Message> = new Map([
  ['create', { key: 'Tạo lưu trú' }],
  ['close', { key: 'Kết thúc lưu trú' }],
]);
const reservationUpdate = { key: 'Cập nhật lưu trú' };
/** A record this client does not know yet (a newer backend) reads as an activity, never as its code. */
const unknownActivity = { key: 'Hoạt động khác' };

/** Title of one staff activity record, for every app that shows a staff member's history (B53). */
export function staffActivityLabel({ action, details }: Activity): Message {
  if (action === 'reservation.reservation.update')
    return reservationLabels.get(details?.operation) ?? reservationUpdate;
  return labels.get(action) ?? unknownActivity;
}
