import type { Staff, StaffActivitiesInput, StaffActivity, StaffListInput } from '@repo/entities/staff';
import { developmentPreviewId } from '../../../shared/development-preview';

const createdAt = '2026-01-12T08:00:00Z';

export function developmentStaff(accommodationId: string): Staff[] {
  return [
    {
      id: developmentPreviewId('staff-lan'),
      accommodationId,
      name: 'Nguyễn Ngọc Lan',
      email: 'lan.nguyen@stayflow.test',
      phone: '0912345678',
      active: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: developmentPreviewId('staff-minh'),
      accommodationId,
      name: 'Trần Hoàng Minh',
      email: 'minh.tran@stayflow.test',
      phone: '0987654321',
      active: true,
      createdAt: '2026-02-03T08:00:00Z',
      updatedAt: '2026-02-03T08:00:00Z',
    },
    {
      id: developmentPreviewId('staff-thao'),
      accommodationId,
      name: 'Lê Thu Thảo',
      email: 'thao.le@stayflow.test',
      phone: '0905123456',
      active: true,
      createdAt: '2026-03-16T08:00:00Z',
      updatedAt: '2026-03-16T08:00:00Z',
    },
    {
      id: developmentPreviewId('staff-tuan'),
      accommodationId,
      name: 'Phạm Anh Tuấn',
      email: 'tuan.pham@stayflow.test',
      phone: null,
      active: false,
      createdAt: '2026-04-10T08:00:00Z',
      updatedAt: '2026-06-01T08:00:00Z',
    },
  ];
}

export function developmentStaffPage(accommodationId: string, input: StaffListInput) {
  const normalizedName = input.name?.trim().toLocaleLowerCase('vi');
  const normalizedEmail = input.email?.trim().toLocaleLowerCase('vi');
  const items = developmentStaff(accommodationId).filter(
    (staff) =>
      (normalizedName === undefined || staff.name.toLocaleLowerCase('vi').includes(normalizedName)) &&
      (normalizedEmail === undefined || staff.email.toLocaleLowerCase('vi').includes(normalizedEmail)) &&
      (input.active === undefined || staff.active === input.active),
  );
  return { items, page: input.page ?? 0, size: input.size ?? 20, hasNext: false };
}

export function developmentStaffActivities(
  accommodationId: string,
  staffId: string,
  input: StaffActivitiesInput = {},
): { items: StaffActivity[]; nextCursor: null } {
  const items: StaffActivity[] = [
    {
      id: developmentPreviewId('activity-shift'),
      accommodationId,
      staffId,
      workShiftId: developmentPreviewId('shift'),
      action: 'WORK_SHIFT_STARTED',
      targetType: 'WORK_SHIFT',
      targetId: developmentPreviewId('shift'),
      details: {},
      occurredAt: '2026-11-16T01:00:00Z',
    },
    {
      id: developmentPreviewId('activity-task'),
      accommodationId,
      staffId,
      workShiftId: developmentPreviewId('shift'),
      action: 'task.task.complete',
      targetType: 'TASK',
      targetId: developmentPreviewId('task-205'),
      details: { roomCode: '205' },
      occurredAt: '2026-11-16T03:25:00Z',
    },
  ];
  return { items: items.slice(0, input.size ?? items.length), nextCursor: null };
}
