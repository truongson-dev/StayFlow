import { isStaffTaskInProgress, takesTasks, type Task } from '@repo/entities/task';
import type { StaffRosterMember } from '@repo/entities/staff';

export const staffStatusOptions = ['ready', 'busy'] as const;
export type StaffStatusFilter = 'all' | (typeof staffStatusOptions)[number];
export type StaffDutyFilter = 'all' | 'on-duty' | 'off-duty';
export interface StaffFilters {
  staffDuty: StaffDutyFilter;
  staffStatus: StaffStatusFilter;
}
export const defaultStaffFilters: StaffFilters = { staffDuty: 'all', staffStatus: 'all' };
const searchKey = (value: string) =>
  value.trim().toLocaleLowerCase('vi-VN').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

/** Roster availability includes supervisors who inspect rooms; per-task assignment still uses backend eligibility. */
const takesOperationalWork = (roles: readonly string[]) => takesTasks(roles) || roles.includes('manager');

export function dispatchStaffStatus(
  person: Pick<StaffRosterMember, 'id' | 'onDuty' | 'roleCodes'>,
  tasks: readonly Task[] | undefined,
) {
  if (!person.onDuty) return 'off-duty';
  if (!takesOperationalWork(person.roleCodes)) return 'on-duty';
  if (!tasks) return 'unknown';
  return tasks.some((task) => isStaffTaskInProgress(task, person.id)) ? 'busy' : 'ready';
}

/**
 * View filters over the whole work roster, before UI pagination; off-duty staff are never ready.
 * Housekeepers perform service work and managers inspect it. Other roles without either responsibility stay hidden.
 */
export function filterDispatchStaff(
  people: readonly StaffRosterMember[],
  tasks: readonly Task[] | undefined,
  filters: StaffFilters,
  name: string,
) {
  const query = searchKey(name);
  return people.filter(
    (person) =>
      takesOperationalWork(person.roleCodes) &&
      searchKey(person.name).includes(query) &&
      (filters.staffDuty === 'all' || person.onDuty === (filters.staffDuty === 'on-duty')) &&
      (filters.staffStatus === 'all' || dispatchStaffStatus(person, tasks) === filters.staffStatus),
  );
}
