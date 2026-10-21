import { z } from 'zod';

// Source: staff/adapter/inbound/web/response/StaffResponses.kt.
const instant = z.iso.datetime({ offset: true });
export const staffSchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  email: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  active: z.boolean(),
  createdAt: instant,
  updatedAt: instant,
});
export const staffPageSchema = z.object({
  items: z.array(staffSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});
export const staffActivitySchema = z.object({
  id: z.string(),
  accommodationId: z.string(),
  staffId: z.string(),
  workShiftId: z.string().nullable(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string().nullable(),
  details: z.record(z.string(), z.string()),
  occurredAt: instant,
});
export const staffActivityPageSchema = z.object({
  items: z.array(staffActivitySchema),
  nextCursor: z.string().nullable(),
});
export type Staff = z.infer<typeof staffSchema>;
export type StaffActivity = z.infer<typeof staffActivitySchema>;
export interface StaffListInput {
  name?: string;
  email?: string;
  active?: boolean;
  page?: number;
  size?: number;
}
export interface StaffActivitiesInput {
  staffId?: string;
  from?: string;
  until?: string;
  cursor?: string;
  size?: number;
}

/** Staff current, start, stop and extend duty share the persisted shift response. */
export const stoppedWorkShiftSchema = z.object({
  id: z.string(),
  staffId: z.string(),
  accommodationId: z.string(),
  startedAt: instant,
  expectedEndAt: instant,
  endedAt: instant.nullable(),
});
/** Minimum duty facts consumed by shift presentation and activity filters. */
export type WorkShift = Pick<z.infer<typeof stoppedWorkShiftSchema>, 'id' | 'startedAt' | 'expectedEndAt'>;
export type StoppedWorkShift = z.infer<typeof stoppedWorkShiftSchema>;

// Source: StaffController GET /work-shifts/current. Shift state is independent of login credentials.
export const myWorkShiftSchema = z.object({
  shift: stoppedWorkShiftSchema.nullable(),
  serverTime: instant,
  durationOptions: z.array(z.union([z.literal(4), z.literal(8), z.literal(12)])),
  customDuration: z
    .object({
      minMinutes: z.number().int().positive(),
      maxMinutes: z.number().int().positive(),
      stepMinutes: z.number().int().positive(),
    })
    .nullable()
    .optional(),
});
export type MyWorkShift = z.infer<typeof myWorkShiftSchema>;
export type MyWorkShiftSnapshot = MyWorkShift & { readStartedAt: number };

export function workShiftRemainingMs(state: MyWorkShiftSnapshot | undefined, now: number): number {
  if (!state?.shift || state.shift.endedAt) return 0;
  return Math.max(
    0,
    Date.parse(state.shift.expectedEndAt) - Date.parse(state.serverTime) - Math.max(0, now - state.readStartedAt),
  );
}

/** Compare using the server clock and elapsed client time, never the client's wall-clock zone. */
export function isWorkShiftActive(state: MyWorkShift, elapsedMs = 0): boolean {
  const now = Date.parse(state.serverTime) + Math.max(0, elapsedMs);
  return Boolean(
    state.shift &&
    !state.shift.endedAt &&
    Date.parse(state.shift.startedAt) <= now &&
    now < Date.parse(state.shift.expectedEndAt),
  );
}

// Source: StaffController /staff/on-duty, EmployeeRosterPolicy.employeeRoles; operational roles are intentionally closed.
export const employeeRoleSchema = z.enum(['manager', 'receptionist', 'housekeeper', 'accountant', 'storekeeper']);
export type EmployeeRole = z.infer<typeof employeeRoleSchema>;
export const onDutyStaffSchema = z.object({
  id: z.string(),
  name: z.string(),
  roleCodes: z.array(employeeRoleSchema).min(1),
});
export type OnDutyStaff = z.infer<typeof onDutyStaffSchema>;
export const onDutyStaffPageSchema = z.object({
  items: z.array(onDutyStaffSchema),
  page: z.number().int().nonnegative(),
  size: z.number().int().positive(),
  hasNext: z.boolean(),
});
export interface OnDutyStaffInput {
  roleCode?: EmployeeRole;
  page?: number;
  size?: number;
}

// Source: StaffController /staff/roster; onDuty is shift presence, not account active/network status.
export const staffRosterSchema = onDutyStaffSchema.extend({ onDuty: z.boolean() });
export type StaffRosterMember = z.infer<typeof staffRosterSchema>;
export const staffRosterPageSchema = onDutyStaffPageSchema.extend({ items: z.array(staffRosterSchema) });
export interface StaffRosterInput extends OnDutyStaffInput {
  name?: string;
  onDuty?: boolean;
}
