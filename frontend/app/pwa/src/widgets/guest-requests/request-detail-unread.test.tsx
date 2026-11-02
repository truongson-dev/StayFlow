import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useEffect: () => undefined,
  useCallback: (callback: unknown) => callback,
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({}),
  useMutation: () => ({}),
}));
vi.mock('@di/ui', () =>
  Object.fromEntries(
    [
      'LoadFailedState',
      'ToastNotice',
      'MobileSubHeader',
      'Button',
      'Card',
      'History',
      'ChevronLeft',
      'ChevronRight',
      'ScrollView',
      'UnderlineChoice',
      'Spinner',
      'Text',
      'Trash2',
      'XStack',
      'YStack',
    ].map((name) => [name, name]),
  ),
);
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: 'ProgressSteps' }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: 'ContentDialog' }));
vi.mock('@/shared/platform', () => ({ useElementSize: () => ({ height: 500 }) }));
vi.mock('@/shared/lib', () => ({
  useGuestText: () => ({
    t: (key: string, ...values: unknown[]) => key.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)])),
    locale: 'vi',
  }),
  formatTime: String,
}));
vi.mock('./request-presentation', () => ({ requestProgressSteps: () => [] }));
vi.mock('./request-chat', () => ({ RequestChat: 'RequestChat' }));
vi.mock('./request-history', () => ({ RequestHistory: 'RequestHistory' }));
vi.mock('./attachment-preview', () => ({ AttachmentPreview: 'AttachmentPreview' }));
vi.mock('./request-order-summary', () => ({ RequestOrderSummary: 'RequestOrderSummary' }));
import { RequestDetail } from './request-detail';
type Node = { type: unknown; props: { children?: unknown; options?: { value: string; label: string }[] } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children)]
      : [];
const dependencies = {
  client: createHttpClient({ baseUrl: 'https://api.test' }),
  queryClient: new QueryClient(),
  sessionScope: 'guest',
  accommodationId: 'hotel',
  multipart: { build: vi.fn(async () => new FormData()) },
};
const render = (unreadCount: number) =>
  nodes(
    RequestDetail({
      dependencies,
      taskId: 'task',
      reservationId: 'stay',
      onClose: vi.fn(),
      loadAttachment: vi.fn(),
      downloadAttachment: vi.fn(),
      subscribeChannel: vi.fn(),
      unreadCount,
    }),
  )
    .find((node) => node.type === 'UnderlineChoice')!
    .props.options!.find((option) => option.value === 'chat')!.label;
beforeEach(() => vi.stubGlobal('React', React));
afterEach(() => vi.unstubAllGlobals());
it('shows the existing unread count beside the translated chat tab and removes it when read state clears', () => {
  expect(render(2)).toBe('Trao đổi' + ' (2)');
  expect(render(0)).toBe('Trao đổi');
});
