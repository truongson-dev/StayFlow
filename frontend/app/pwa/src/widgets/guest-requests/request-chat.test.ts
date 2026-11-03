import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '@di/ui';
import { channelsQueryOptions, messageHistoryQueryOptions } from '@repo/entities/conversation';
import { createHttpClient } from '@repo/shared/api';
import { RequestChat } from './request-chat';

vi.mock('@/shared/lib', () => ({
  describeRequestError: () => null,
  formatTime: (value: string) => value,
  useGuestText: () => ({
    t: (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
    locale: 'vi',
    message: String,
  }),
}));
vi.mock('@/shared/platform', () => ({
  useElementSize: () => ({ height: 220, ref: () => undefined }),
  useGuestViewport: () => ({ height: 568, width: 320 }),
  createAttachmentPreview: vi.fn(),
  createMessageId: vi.fn(),
  filesFromInput: vi.fn(),
}));
vi.stubGlobal('React', React);

function render(status: Parameters<typeof RequestChat>[0]['taskStatus'], messageCount = 1) {
  const fetcher = vi.fn(async () => Response.json({}));
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const client = createHttpClient({ baseUrl: 'https://guest.example.test', fetcher: () => fetcher() });
  const dependencies = {
    client,
    queryClient,
    sessionScope: 'guest-test',
    accommodationId: 'hotel',
    multipart: { build: vi.fn(async () => new FormData()) },
  };
  const timestamp = '2026-10-14T15:00:00Z';
  queryClient.setQueryData(channelsQueryOptions(client, 'guest-test', 'hotel', { taskId: 'task' }).queryKey, {
    items: [
      {
        id: 'channel',
        accommodationId: 'hotel',
        taskId: 'task',
        name: '',
        description: null,
        sortOrder: 0,
        active: true,
        voiceOpen: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    nextAfterId: null,
  });
  queryClient.setQueryData(
    messageHistoryQueryOptions({ ...dependencies, channelId: 'channel' }).queryKey,
    Array.from({ length: messageCount }, (_, index) => ({
      id: `message-${index}`,
      channelId: 'channel',
      senderStaffId: null,
      senderReservationId: 'stay',
      body: `Trao đổi đã có vẫn đọc được. Nội dung ${index}`,
      clientMessageId: 'original-message',
      createdAt: timestamp,
      updatedAt: timestamp,
      attachments: [],
    })),
  );
  const markup = renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(
        UIProvider,
        null,
        React.createElement(RequestChat, {
          dependencies,
          taskId: 'task',
          taskStatus: status,
          loadAttachment: vi.fn(),
          downloadAttachment: vi.fn(),
          subscribeChannel: () => () => undefined,
        }),
      ),
    ),
  );
  expect(fetcher).not.toHaveBeenCalled();
  queryClient.clear();
  return markup;
}

describe('chat presentation follows current task status before channel refresh', () => {
  it.each(['completed', 'cancelled_by_guest', 'cancelled_by_reception'] as const)(
    'keeps %s history readable while removing a stale active-channel composer',
    (status) => {
      const markup = render(status);
      expect(markup).toContain('Trao đổi đã có vẫn đọc được.');
      expect(markup).toContain('Yêu cầu đã đóng. Bạn có thể xem lại trao đổi.');
      expect(markup).not.toMatch(/<textarea\b/);
    },
  );
  it.each(['claimed', 'force_assigned'] as const)('retains the assigned %s composer and history', (status) => {
    const markup = render(status);
    expect(markup).toContain('Trao đổi đã có vẫn đọc được.');
    expect(markup).toMatch(/<textarea\b/);
  });
});

describe('guest chat uses a continuous conversation', () => {
  it.each(['broadcasted', 'escalated_to_reception'] as const)(
    'explains why %s cannot be messaged without a disabled composer',
    (status) => {
      const markup = render(status);
      expect(markup).toContain('Bạn có thể nhắn tin khi có nhân viên phụ trách.');
      expect(markup).not.toMatch(/<textarea\b/);
      expect(markup).toContain('Trao đổi đã có vẫn đọc được.');
    },
  );
  it('renders every message without horizontal pagination or truncating content', () => {
    const markup = render('claimed', 12);
    for (let index = 0; index < 12; index += 1) expect(markup).toContain(`Nội dung ${index}`);
    expect(markup).not.toContain('Tin trước');
    expect(markup).not.toContain('Tin mới hơn');
  });
});
