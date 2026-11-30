import { Bell, CheckCircle, Clipboard, Clock, History, Send, UserRound, X } from '@di/ui';
import { guestRequestPhase, type Task } from '@repo/entities/task';
import { statusLabel } from './labels';

export interface RequestProgressStep {
  label: string;
  icon: typeof Clock;
  tone: 'done' | 'current' | 'upcoming' | 'cancelled';
}

export function requestProgressSteps(status: Task['status']): readonly RequestProgressStep[] {
  const phase = guestRequestPhase({ status });
  const cancelled = phase === 'cancelled';
  return [
    { label: 'Đã gửi yêu cầu', icon: Send, tone: 'done' },
    {
      label: 'Đang tìm nhân viên',
      icon: Clock,
      tone: phase === 'waiting' ? 'current' : phase === 'assigned' || phase === 'completed' ? 'done' : 'upcoming',
    },
    {
      label: 'Đang xử lý',
      icon: UserRound,
      tone: phase === 'assigned' ? 'current' : phase === 'completed' ? 'done' : 'upcoming',
    },
    {
      label: cancelled ? statusLabel(status) : statusLabel('completed'),
      icon: cancelled ? X : CheckCircle,
      tone: cancelled ? 'cancelled' : phase === 'completed' ? 'current' : 'upcoming',
    },
  ];
}

const activityIcons = new Map<string, typeof Clock>([
  ['created', Send],
  ['claim', UserRound],
  ['assign', Clipboard],
  ['reassign', Clipboard],
  ['complete', CheckCircle],
  ['cancel', X],
  ['withdraw', X],
  ['escalated', Bell],
  ['reminded', Bell],
  ['processing_reminded', Bell],
  ['processing_overdue', Bell],
  ['release', History],
  ['room_moved', History],
]);

export const requestActivityIcon = (action: string): typeof Clock => activityIcons.get(action) ?? Clock;
