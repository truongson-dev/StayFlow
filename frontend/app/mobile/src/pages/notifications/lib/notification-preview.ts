import type { Notification } from '@repo/entities/notification';
import { developmentPreviewId } from '../../../shared/development-preview';

const minutesAgo = (now: Date, minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

export function developmentNotifications(now: Date): Notification[] {
  return [
    {
      id: developmentPreviewId('notification-task-205'),
      kind: 'TASK_AVAILABLE',
      requestId: developmentPreviewId('task-205'),
      title: 'Có công việc mới',
      body: 'Dọn phòng sau khi khách trả',
      params: { roomCode: '205', content: 'Dọn phòng sau khi khách trả' },
      createdAt: minutesAgo(now, 6),
      readAt: null,
      pushStatus: 'DONE',
    },
    {
      id: developmentPreviewId('notification-message'),
      kind: 'CHANNEL_MESSAGE',
      requestId: null,
      channelId: developmentPreviewId('channel-reception'),
      messageId: developmentPreviewId('message-reception'),
      title: 'Lễ tân',
      body: 'Phòng 302 cần bổ sung hai khăn tắm.',
      params: { senderName: 'Lễ tân', senderKind: 'STAFF', text: 'Phòng 302 cần bổ sung hai khăn tắm.' },
      createdAt: minutesAgo(now, 24),
      readAt: null,
      pushStatus: 'DONE',
    },
    {
      id: developmentPreviewId('notification-overdue'),
      kind: 'TASK_PROCESSING_OVERDUE',
      requestId: developmentPreviewId('task-101'),
      title: 'Công việc quá hạn xử lý',
      body: 'Kiểm tra điều hòa',
      params: { roomCode: '101', content: 'Kiểm tra điều hòa' },
      createdAt: minutesAgo(now, 58),
      readAt: null,
      pushStatus: 'DONE',
    },
    {
      id: developmentPreviewId('notification-complete'),
      kind: 'TASK_COMPLETED',
      requestId: developmentPreviewId('task-308'),
      title: 'Công việc đã hoàn tất',
      body: 'Bổ sung nước uống',
      params: { roomCode: '308', content: 'Bổ sung nước uống' },
      createdAt: minutesAgo(now, 130),
      readAt: minutesAgo(now, 100),
      pushStatus: 'DONE',
    },
    {
      id: developmentPreviewId('notification-checkout'),
      kind: 'CHECKOUT_REQUESTED',
      requestId: null,
      title: 'Khách yêu cầu trả phòng',
      body: 'Đặt phòng BK-2408 · phòng 402',
      params: { bookingCode: 'BK-2408', roomCodes: '402' },
      createdAt: minutesAgo(now, 1_500),
      readAt: minutesAgo(now, 1_480),
      pushStatus: 'DONE',
    },
  ];
}
