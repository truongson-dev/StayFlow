import type { Message } from '@repo/shared/i18n';
import type { Task, TaskActivity } from '../model/task.schema';
import { taskReleaseTrigger, type TaskReleaseTrigger } from './task-handover';
import { isCheckoutInspectionTask } from './task-origin';

/** One label per task category for every app; each app translates the `Message`. */
export const taskCategoryLabels: Readonly<Record<Task['category'], Message>> = {
  'house-keeping': { key: 'Dọn phòng' },
  supplies: { key: 'Bổ sung vật dụng' },
  serving: { key: 'Phục vụ' },
  maintenance: { key: 'Bảo trì' },
  complaint: { key: 'Phản ánh' },
  emergency: { key: 'Khẩn cấp' },
  other: { key: 'Yêu cầu khác' },
};

/**
 * The name of one task: its category, except the room inspection Booking raises before check-out, which is filed as
 * house-keeping but is an inspection, not a cleaning (the badge the staff app shows on it).
 */
export function taskTitleLabel(task: Pick<Task, 'category' | 'origin'>): Message {
  return isCheckoutInspectionTask(task) ? { key: 'Kiểm tra trả phòng' } : taskCategoryLabels[task.category];
}

/** One label per task status, so a card, a filter and a detail never name the same state differently (B54). */
export const taskStatusLabels: Readonly<Record<Task['status'], Message>> = {
  broadcasted: { key: 'Chờ nhận' },
  claimed: { key: 'Đang xử lý' },
  escalated_to_reception: { key: 'Cần điều phối' },
  force_assigned: { key: 'Đã phân công' },
  completed: { key: 'Đã hoàn thành' },
  cancelled_by_guest: { key: 'Khách đã hủy' },
  cancelled_by_reception: { key: 'Lễ tân đã hủy' },
};

/**
 * One colour family per status, matching `TaskStatusChip` tones: waiting for staff, being handled, done, withdrawn.
 * A force-assigned task is being handled like a claimed one, not done (R6-09).
 */
export const taskStatusTones: Readonly<Record<Task['status'], 'pending' | 'active' | 'success' | 'neutral'>> = {
  broadcasted: 'pending',
  escalated_to_reception: 'pending',
  claimed: 'active',
  force_assigned: 'active',
  completed: 'success',
  cancelled_by_guest: 'neutral',
  cancelled_by_reception: 'neutral',
};

/**
 * The guest's view of a request status (PWA, C20): who is handling it, in words a guest reads instead of the staff
 * queue terms ("Chờ nhận", "Cần điều phối"). Categories use `taskCategoryLabels` in every app.
 */
export const guestTaskStatusLabels: Readonly<Record<Task['status'], Message>> = {
  broadcasted: { key: 'Đang tìm nhân viên' },
  claimed: { key: 'Nhân viên đã nhận' },
  escalated_to_reception: { key: 'Đang điều phối' },
  force_assigned: { key: 'Đã phân công' },
  completed: { key: 'Đã hoàn thành' },
  cancelled_by_guest: { key: 'Đã hủy' },
  cancelled_by_reception: { key: 'Lễ tân đã hủy' },
};

/** Inspection withdrawal can be a failed check or a room move; its timeline explains why. */
export function taskStatusLabel(task: Pick<Task, 'status'> & Partial<Pick<Task, 'origin'>>): Message {
  if (task.status === 'cancelled_by_reception' && task.origin === 'housekeeping_inspection') {
    return { key: 'Đã dừng kiểm tra' };
  }
  return taskStatusLabels[task.status];
}

// Source: task/domain TaskActivity actions written by the task services.
const activityLabels: ReadonlyMap<string, Message> = new Map(
  Object.entries({
    created: { key: 'Khởi tạo yêu cầu' },
    edited: { key: 'Chỉnh sửa yêu cầu' },
    claim: { key: 'Nhận công việc' },
    assign: { key: 'Đã phân công' },
    reassign: { key: 'Lễ tân chuyển việc cho người khác' },
    complete: { key: 'Hoàn thành' },
    cancel: { key: 'Khách đã hủy' },
    withdraw: { key: 'Lễ tân đã hủy' },
    escalated: { key: 'Chuyển đến lễ tân' },
    reminded: { key: 'Nhắc nhận việc' },
    processing_reminded: { key: 'Nhắc xử lý công việc' },
    processing_overdue: { key: 'Công việc quá hạn xử lý' },
    release: { key: 'Trả việc' },
    deferred: { key: 'Tạm hoãn dọn phòng' },
    resumed: { key: 'Tiếp tục dọn phòng' },
    inspection_requested: { key: 'Đã yêu cầu kiểm tra sau dọn' },
    inspection_rejected: { key: 'Kiểm tra chưa đạt, đã yêu cầu dọn lại' },
    room_moved: { key: 'Khách đổi phòng, việc chuyển theo phòng mới' },
  }),
);
const releaseLabels: Readonly<Record<TaskReleaseTrigger, Message>> = {
  self: { key: 'Nhân viên trả việc' },
  dispatcher: { key: 'Lễ tân thu hồi việc' },
  shift_ending: { key: 'Trả việc khi hết ca' },
  shift_ended: { key: 'Hết ca, việc tự trả về' },
  access_revoked: { key: 'Mất quyền xử lý, việc tự trả về' },
};
/** An action this client does not know yet (a newer backend) still reads as a task step, never as its code. */
const unknownActivity: Message = { key: 'Cập nhật công việc' };

/** Title of one task timeline step; a release names who or what released it. */
export function taskActivityLabel(item: Pick<TaskActivity, 'action' | 'details'>): Message {
  const trigger = taskReleaseTrigger(item);
  if (trigger) return releaseLabels[trigger];
  return activityLabels.get(item.action) ?? unknownActivity;
}

/**
 * The guest's words for each step of their request (PWA, REQ-08). A guest reads only the step and its time (REQ-01),
 * so a step never names staff or a reason: a return reads as the hotel finding someone else, whoever released it.
 * A reception close reads as the status badge does. `edited` is left out: only internal tasks are edited.
 */
const guestActivityLabels: ReadonlyMap<string, Message> = new Map(
  Object.entries({
    created: { key: 'Đã gửi yêu cầu' },
    claim: { key: 'Nhân viên đã nhận' },
    assign: { key: 'Đã phân công nhân viên' },
    reassign: { key: 'Đã chuyển cho nhân viên khác' },
    complete: { key: 'Đã hoàn thành' },
    cancel: { key: 'Đã hủy yêu cầu' },
    withdraw: guestTaskStatusLabels.cancelled_by_reception,
    escalated: { key: 'Đang điều phối' },
    reminded: { key: 'Đã nhắc nhân viên' },
    processing_reminded: { key: 'Đã nhắc nhân viên' },
    processing_overdue: { key: 'Đã nhắc nhân viên' },
    release: { key: 'Đang tìm nhân viên khác' },
    room_moved: { key: 'Yêu cầu chuyển theo phòng mới của bạn' },
  }),
);
const unknownGuestActivity: Message = { key: 'Yêu cầu được cập nhật' };

/** Title of one step of a guest's request timeline. */
export function guestTaskActivityLabel(item: Pick<TaskActivity, 'action'>): Message {
  return guestActivityLabels.get(item.action) ?? unknownGuestActivity;
}
