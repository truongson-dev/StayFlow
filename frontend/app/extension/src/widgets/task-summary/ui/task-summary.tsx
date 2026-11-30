import { formatStayTime, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { type ReactNode } from 'react';
import {
  Text,
  TaskPreview,
  Bed,
  Package,
  ConciergeBell,
  Settings,
  MessageSquareText,
  Siren,
  SlidersHorizontal,
  YStack,
} from '@di/ui';
import { isTaskCancelled, taskStatusLabel, taskStatusTones, type Task } from '@repo/entities/task';

export function TaskSummary({
  task,
  cashState,
  timeZone,
  roomCode,
  ownerName,
  onOpen,
  actions,
  history,
}: {
  task: Task;
  cashState?: 'pending' | 'received';
  /** The hotel clock the created time is read in (R5-26: every row says when the request came in). */
  timeZone: string;
  roomCode?: string;
  ownerName?: string;
  onOpen: () => void;
  actions?: ReactNode;
  history?: ReactNode;
}) {
  useUiLanguage();
  const received = task.status === 'claimed' || task.status === 'force_assigned' || task.status === 'completed';
  const completed = task.status === 'completed';
  const statusLabel = translateMessage(taskStatusLabel(task));
  const Icon = {
    'house-keeping': Bed,
    supplies: Package,
    serving: ConciergeBell,
    maintenance: Settings,
    complaint: MessageSquareText,
    emergency: Siren,
    other: SlidersHorizontal,
  } satisfies Record<Task['category'], typeof Bed>;
  const CategoryIcon = Icon[task.category];
  return (
    <TaskPreview
      title={task.content}
      icon={
        <YStack padding={4} borderRadius="$field" backgroundColor="$subtle" flexShrink={0}>
          <CategoryIcon size={24} color={task.category === 'emergency' ? '$operationsDangerTextThemed' : '$primary'} />
        </YStack>
      }
      metadata={
        <Text fontSize={12} lineHeight={16} color="$operationsTextMutedThemed" textAlign="left">
          {[formatStayTime(task.createdAt, timeZone), roomCode ? `P.${roomCode}` : null, ownerName]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      }
      status={cashState === 'pending' ? translateUi('Cần thu tiền') : statusLabel}
      tone={cashState === 'pending' ? 'pending' : taskStatusTones[task.status]}
      openLabel={translateUi('Xem công việc: {0}', task.content)}
      onOpen={onOpen}
      actions={actions}
      footer={history}
      steps={
        isTaskCancelled(task)
          ? undefined
          : [
              { label: translateUi('Khởi tạo'), reached: true },
              { label: translateUi('Nhận'), reached: received },
              { label: translateUi('Hoàn thành'), reached: completed },
              ...(cashState ? [{ label: translateUi('Đã nhận tiền'), reached: cashState === 'received' }] : []),
            ]
      }
    />
  );
}
