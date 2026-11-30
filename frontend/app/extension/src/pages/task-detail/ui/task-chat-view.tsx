import { Button, Card, CardContent, Text, ToastNotice, YStack } from '@di/ui';
import { translateUi } from '@/shared/lib';
import type { useTaskChat } from '../model/use-task-chat';
import { TaskChat } from './task-chat';

/** The task's conversation with the guest, shared by the holder's and the administrators' views of the task. */
export function TaskChatView({
  chat,
  dependencies,
  taskId,
  content,
  actorId,
  canSend,
  holder,
  openStream,
}: {
  chat: ReturnType<typeof useTaskChat>;
  dependencies: Parameters<typeof TaskChat>[0]['dependencies'];
  taskId: string;
  content: string | undefined;
  actorId: string;
  canSend: boolean;
  /** Whether the viewer holds the request: only the holder follows the conversation by joining it. */
  holder: boolean;
  openStream?: (channelId: string) => () => void;
}) {
  return (
    <YStack flexGrow={1} gap={16}>
      {chat.discarding && (
        <Card role="region" aria-label={translateUi('Bỏ tin nhắn chưa gửi')}>
          <CardContent>
            <Text>{translateUi('Bỏ bản nháp tin nhắn và quay lại công việc?')}</Text>
            <Button intent="danger" disabled={chat.navigation.pending} onPress={chat.close}>
              {translateUi('Bỏ bản nháp tin nhắn')}
            </Button>
            <Button intent="outline" onPress={chat.keepWriting}>
              {translateUi('Tiếp tục soạn')}
            </Button>
          </CardContent>
        </Card>
      )}
      <div inert={chat.discarding} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Text>{content}</Text>
        <TaskChat
          openStream={openStream}
          dependencies={dependencies}
          taskId={taskId}
          actorId={actorId}
          canSend={canSend}
          managedMembership={!holder}
          onNavigationState={chat.setNavigation}
        />
      </div>
      {chat.navigation.pending && (
        <ToastNotice tone="info">{translateUi('Đang gửi tin nhắn. Vui lòng chờ trước khi quay lại.')}</ToastNotice>
      )}
    </YStack>
  );
}
