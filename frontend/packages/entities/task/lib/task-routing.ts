import type { Message } from '@repo/shared/i18n';
import type { Task, TaskActivity } from '../model/task.schema';
import { takesTasks } from './staff-task';

type RoutingEvent = Pick<TaskActivity, 'action' | 'details' | 'routingReason' | 'routingThresholdMinutes'>;

/** Legacy escalations only had the no-staff detail; an escalation without it was the waiting SLA. */
function routingReason(event: RoutingEvent): string | null {
  if (event.routingReason) return event.routingReason;
  if (event.action === 'escalated') return event.details.reason ?? 'overdue_unclaimed';
  if (event.action === 'release') return 'release';
  return null;
}

function routingCopy(event: RoutingEvent): { explanation: Message; timeline: Message } | null {
  if (event.action !== 'escalated' && event.action !== 'release') return null;
  switch (routingReason(event)) {
    case 'overdue_unclaimed':
      return event.routingThresholdMinutes != null
        ? {
            explanation: {
              key: 'Việc đã chuyển lễ tân điều phối vì quá {0} phút chưa ai nhận. Lễ tân sẽ phân công, bạn chưa thể tự nhận.',
              values: [event.routingThresholdMinutes],
            },
            timeline: { key: 'Quá {0} phút chưa ai nhận', values: [event.routingThresholdMinutes] },
          }
        : {
            explanation: {
              key: 'Việc đã chuyển lễ tân điều phối vì quá thời gian chờ mà chưa ai nhận. Lễ tân sẽ phân công, bạn chưa thể tự nhận.',
            },
            timeline: { key: 'Quá thời gian chờ, chưa ai nhận' },
          };
    case 'no_staff_on_duty':
      return {
        explanation: {
          key: 'Việc đã chuyển lễ tân điều phối vì không có nhân viên đang trong ca. Lễ tân sẽ phân công, bạn chưa thể tự nhận.',
        },
        timeline: { key: 'Không có nhân viên trong ca' },
      };
    case 'release':
      return {
        explanation: {
          key: 'Việc đã được trả lại cho lễ tân điều phối. Lễ tân sẽ phân công lại, bạn chưa thể tự nhận.',
        },
        timeline: { key: 'Nhân viên trả lại việc' },
      };
    default:
      return null;
  }
}

/** The existing field execution view excludes desk roles, including read-only reception. */
export function isTaskExecutionStaff(roleCodes: readonly string[]): boolean {
  return takesTasks(roleCodes) && !roleCodes.some((role) => role === 'receptionist' || role === 'manager');
}

/** The timeline is chronological. A newer return replaces the original escalation cause. */
export function taskRoutingExplanation(
  task: Pick<Task, 'status' | 'ownerStaffId'>,
  activities: readonly RoutingEvent[] | undefined,
  roleCodes: readonly string[],
): Message | null {
  if (!isTaskExecutionStaff(roleCodes) || task.status !== 'escalated_to_reception' || task.ownerStaffId !== null)
    return null;
  const latest =
    activities &&
    [...activities]
      .reverse()
      .find((event) => ['escalated', 'release', 'claim', 'assign', 'reassign'].includes(event.action));
  return latest ? (routingCopy(latest)?.explanation ?? null) : null;
}

/** Only a reception-routing event adds a reason; ordinary returns keep their existing handover details. */
export function taskRoutingTimelineReason(event: RoutingEvent): Message | null {
  if (event.action === 'release' && event.routingReason !== 'release') return null;
  return routingCopy(event)?.timeline ?? null;
}
