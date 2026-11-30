import { describe, expect, it } from 'vitest';
import { taskRoutingExplanation, taskRoutingTimelineReason } from './task-routing';
import { taskActivitySchema, type Task, type TaskActivity } from '../model/task.schema';

const waiting = { status: 'escalated_to_reception', ownerStaffId: null } satisfies Pick<
  Task,
  'status' | 'ownerStaffId'
>;
const event = (fields: Partial<TaskActivity> = {}): TaskActivity => ({
  id: 'route',
  actorStaffId: null,
  actorReservationId: null,
  action: 'escalated',
  details: {},
  occurredAt: '2026-10-30T01:00:00Z',
  ...fields,
});

describe('reception routing explanation', () => {
  it.each([4, 17, 53])('uses the captured %i minutes in both messages', (minutes) => {
    const activity = event({ routingReason: 'overdue_unclaimed', routingThresholdMinutes: minutes });
    expect(taskRoutingExplanation(waiting, [activity], ['housekeeper'])).toEqual({
      key: 'Việc đã chuyển lễ tân điều phối vì quá {0} phút chưa ai nhận. Lễ tân sẽ phân công, bạn chưa thể tự nhận.',
      values: [minutes],
    });
    expect(taskRoutingTimelineReason(activity)).toEqual({ key: 'Quá {0} phút chưa ai nhận', values: [minutes] });
    expect(taskActivitySchema.parse(activity).routingThresholdMinutes).toBe(minutes);
  });
  it.each([undefined, null, 'overdue_unclaimed'])('never invents a legacy threshold (%s)', (routingReason) => {
    const activity = event({ routingReason, routingThresholdMinutes: null });
    expect(taskRoutingExplanation(waiting, [activity], ['housekeeper'])?.key).toContain(
      'vì quá thời gian chờ mà chưa ai nhận',
    );
    expect(taskRoutingExplanation(waiting, [activity], ['housekeeper'])?.values).toBeUndefined();
    expect(taskRoutingTimelineReason(activity)).toEqual({ key: 'Quá thời gian chờ, chưa ai nhận' });
  });
  it.each([{ routingReason: 'no_staff_on_duty' }, { details: { reason: 'no_staff_on_duty' } }])(
    'explains the actual no-staff cause including legacy details',
    (fields) => {
      const activity = event(fields);
      expect(taskRoutingExplanation(waiting, [activity], ['housekeeper'])?.key).toContain(
        'vì không có nhân viên đang trong ca',
      );
      expect(taskRoutingTimelineReason(activity)).toEqual({ key: 'Không có nhân viên trong ca' });
    },
  );
  it('uses the latest return instead of an older overdue escalation', () => {
    const returned = event({ action: 'release', routingReason: 'release', details: { trigger: 'self' } });
    const activities = [
      event({ routingReason: 'overdue_unclaimed', routingThresholdMinutes: 17 }),
      event({ action: 'assign' }),
      returned,
    ];
    expect(taskRoutingExplanation(waiting, activities, ['housekeeper'])).toEqual({
      key: 'Việc đã được trả lại cho lễ tân điều phối. Lễ tân sẽ phân công lại, bạn chưa thể tự nhận.',
    });
    expect(taskRoutingTimelineReason(returned)).toEqual({ key: 'Nhân viên trả lại việc' });
  });
  it('recognizes an old return without giving a routing label to every pool return', () => {
    const returned = event({ action: 'release', details: { reason: 'Need another worker', trigger: 'self' } });
    expect(taskRoutingExplanation(waiting, [event(), returned], ['housekeeper'])?.key).toContain('được trả lại');
    expect(taskRoutingTimelineReason(returned)).toBeNull();
  });
  it.each([
    'broadcasted',
    'claimed',
    'force_assigned',
    'completed',
    'cancelled_by_guest',
    'cancelled_by_reception',
  ] as const)('does not show a box in %s', (status) => {
    expect(taskRoutingExplanation({ ...waiting, status }, [event()], ['housekeeper'])).toBeNull();
  });
  it('leaves reception and owned tasks unchanged', () => {
    for (const roles of [[], ['manager'], ['housekeeper', 'receptionist'], ['housekeeper', 'manager']]) {
      expect(taskRoutingExplanation(waiting, [event()], roles)).toBeNull();
    }
    expect(taskRoutingExplanation(waiting, [event()], ['receptionist'])).toBeNull();
    expect(taskRoutingExplanation({ ...waiting, ownerStaffId: 'staff' }, [event()], ['housekeeper'])).toBeNull();
  });
  it('does not mistake missing history or a newer unknown cause for overdue waiting', () => {
    expect(taskRoutingExplanation(waiting, undefined, ['housekeeper'])).toBeNull();
    expect(taskRoutingExplanation(waiting, [], ['housekeeper'])).toBeNull();
    expect(taskRoutingExplanation(waiting, [event(), event({ action: 'assign' })], ['housekeeper'])).toBeNull();
    const unknown = event({ routingReason: 'new-cause' });
    expect(taskRoutingExplanation(waiting, [event(), unknown], ['housekeeper'])).toBeNull();
    expect(taskRoutingTimelineReason(unknown)).toBeNull();
    expect(taskRoutingTimelineReason(event({ action: 'processing_overdue' }))).toBeNull();
  });
});
