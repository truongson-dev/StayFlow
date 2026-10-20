import type { HttpClient } from '@repo/shared/api';
import {
  myWorkShiftSchema,
  staffRosterPageSchema,
  type StaffRosterInput,
  onDutyStaffPageSchema,
  type OnDutyStaffInput,
  staffPageSchema,
  staffActivityPageSchema,
  type StaffListInput,
  type StaffActivitiesInput,
} from '../model/staff.schema';

export function createStaffApi(client: HttpClient) {
  const path = (id: string) => `/api/staff/accommodations/${encodeURIComponent(id)}`;
  return {
    myWorkShift: (id: string, signal?: AbortSignal) =>
      client.request(`${path(id)}/work-shifts/current`, myWorkShiftSchema, { signal }),
    listRoster: (id: string, input: StaffRosterInput = {}, signal?: AbortSignal) =>
      client.request(`${path(id)}/staff/roster`, staffRosterPageSchema, { query: { ...input }, signal }),
    listOnDutyStaff: (id: string, input: OnDutyStaffInput = {}, signal?: AbortSignal) =>
      client.request(`${path(id)}/staff/on-duty`, onDutyStaffPageSchema, { query: { ...input }, signal }),
    listStaff: (id: string, input: StaffListInput = {}, signal?: AbortSignal) =>
      client.request(`${path(id)}/staff`, staffPageSchema, { query: { ...input }, signal }),
    listActivities: (id: string, input: StaffActivitiesInput = {}, signal?: AbortSignal) =>
      client.request(`${path(id)}/activities`, staffActivityPageSchema, { query: { ...input }, signal }),
  };
}
