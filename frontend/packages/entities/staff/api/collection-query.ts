import { throwIfAborted } from '@repo/shared/lib';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createStaffApi } from './staff-api';
import { staffKeys } from './staff-query';
import type { StaffRosterMember, Staff, OnDutyStaff, EmployeeRole } from '../model/staff.schema';
export interface StaffCollectionDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

export function staffCollectionQueryOptions(d: StaffCollectionDependencies) {
  return queryOptions({
    queryKey: [...staffKeys.lists(d.sessionScope, d.accommodationId), 'collection'],
    queryFn: async ({ signal }) => {
      const staff: Staff[] = [];
      const api = createStaffApi(d.client);
      // Include inactive staff: their historical activities remain visible.
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(await api.listStaff(d.accommodationId, { page, size: 100 }, signal));
        staff.push(...result.items);
        if (!result.hasNext) return staff;
      }
    },
  });
}

/** The directory has no read-by-id endpoint; include inactive historical owners. */
export function staffNamesQueryOptions(d: StaffCollectionDependencies, ownerIds: string[]) {
  return queryOptions({
    ...staffCollectionQueryOptions(d),
    select: (staff) =>
      Object.fromEntries(
        staff.filter((person) => ownerIds.includes(person.id)).map((person) => [person.id, person.name]),
      ),
  });
}

/** Read all server pages before combining the roster with a task-status filter. */
export function onDutyStaffCollectionQueryOptions(d: StaffCollectionDependencies, roleCode?: EmployeeRole) {
  return queryOptions({
    queryKey: [...staffKeys.lists(d.sessionScope, d.accommodationId), 'on-duty-collection', { roleCode }],
    queryFn: async ({ signal }) => {
      const people = new Map<string, OnDutyStaff>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createStaffApi(d.client).listOnDutyStaff(d.accommodationId, { roleCode, page, size: 100 }, signal),
        );
        for (const person of result.items) people.set(person.id, person);
        if (!result.hasNext) return [...people.values()];
      }
    },
  });
}

/** Read the complete ordered roster before applying combined view filters and local pagination. */
export function staffRosterCollectionQueryOptions(d: StaffCollectionDependencies) {
  return queryOptions({
    queryKey: [...staffKeys.lists(d.sessionScope, d.accommodationId), 'roster-collection'],
    queryFn: async ({ signal }) => {
      const people = new Map<string, StaffRosterMember>();
      for (let page = 0; ; page += 1) {
        throwIfAborted(signal);
        const result = unwrapApiResult(
          await createStaffApi(d.client).listRoster(d.accommodationId, { page, size: 100 }, signal),
        );
        for (const person of result.items) people.set(person.id, person);
        if (!result.hasNext)
          return [...people.values()].sort(
            (a, b) => Number(b.onDuty) - Number(a.onDuty) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
          );
      }
    },
  });
}
