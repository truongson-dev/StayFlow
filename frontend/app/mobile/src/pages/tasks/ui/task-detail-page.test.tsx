import { canClaimTask } from '@repo/features/claim-task';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { uiConfig } from '@di/ui/config';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../../../shared/mobile-ui';
import { createHttpClient } from '@repo/shared/api';
import { createI18n, I18nProvider, type Locale } from '@repo/shared/i18n';
import {
  taskDetailQueryOptions,
  taskAttachmentsQueryOptions,
  taskTimelineQueryOptions,
  type Task,
  type TaskActivity,
} from '@repo/entities/task';
import { mobileCatalogs } from '../../../shared/lib';
import { TaskDetailPage } from './task-detail-page';

// Native-only adapters are not exercised by this server-rendered component test.
vi.mock('@di/ui/option-dialog.native', () => ({ ContentDialog: () => null }));
vi.mock('../../../shared/ui', () => ({ MobileDialog: () => null }));
vi.mock('@di/ui/video-attachment.native', () => ({ VideoAttachment: () => null }));
vi.mock('../../../widgets/attachment-image', () => ({ AttachmentImage: () => null }));
vi.mock('../../../widgets/mobile-header', () => ({ useMobileHeaderRefresh: () => undefined }));
vi.mock('react-native', () => ({
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: () => undefined }) },
}));

const task: Task = {
  canClaim: false,
  id: 'task',
  accommodationId: 'hotel',
  roomId: null,
  reservationId: null,
  category: 'house-keeping',
  content: 'Dọn phòng 302',
  status: 'escalated_to_reception',
  createdByStaffId: 'desk',
  origin: 'manual',
  ownerStaffId: null,
  createdAt: '2026-10-30T01:00:00Z',
  updatedAt: '2026-10-30T01:17:00Z',
};
const event: TaskActivity = {
  id: 'route',
  action: 'escalated',
  actorStaffId: null,
  actorReservationId: null,
  details: {},
  routingReason: 'overdue_unclaimed',
  routingThresholdMinutes: 17,
  occurredAt: task.updatedAt,
};
async function render(
  activity: TaskActivity,
  options: {
    status?: Task['status'];
    dispatcher?: boolean;
    roles?: readonly string[];
    locale?: Locale;
    cachedWaitingRevision?: boolean;
    taskOverride?: Partial<Task>;
  } = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const value = { ...task, status: options.status ?? task.status, ...options.taskOverride };
  const client = createHttpClient({
    baseUrl: 'https://fixture.test',
    fetcher: async (url) => {
      const path = String(url);
      const data = path.includes('/activities')
        ? { items: [activity], page: 0, size: 100, hasNext: false }
        : path.includes('/attachments')
          ? []
          : value;
      return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
    },
  });
  const dependencies = {
    client,
    queryClient,
    sessionScope: 'test',
    accommodationId: 'hotel',
    multipart: { build: async () => new FormData() },
  };
  if (options.cachedWaitingRevision) {
    // The open screen already read the waiting task's history. It is still fresh in the cache
    // when the task query receives a new server revision without a content edit.
    queryClient.setQueryData(taskTimelineQueryOptions(dependencies, 'task', task.createdAt).queryKey, {
      items: [{ ...activity, id: 'created', action: 'created', routingReason: null, routingThresholdMinutes: null }],
    });
  }
  await queryClient.fetchQuery(taskDetailQueryOptions(client, 'test', 'hotel', 'task'));
  await queryClient.fetchQuery(taskAttachmentsQueryOptions(client, 'test', 'hotel', 'task'));
  await queryClient.fetchQuery(taskTimelineQueryOptions(dependencies, 'task', value.updatedAt));
  try {
    const markup = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { i18n: createI18n({ mobile: mobileCatalogs }, options.locale ?? 'vi') },
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            UIProvider,
            null,
            createElement(TaskDetailPage, {
              dependencies,
              id: 'task',
              staffId: 'worker',
              roleCodes: options.roles ?? (options.dispatcher ? ['receptionist'] : ['housekeeper']),
              canClaim: canClaimTask,
              canComplete: false,
              canDispatch: options.dispatcher ?? false,
              canAssign: () => false,
              canReadRooms: false,
              onPickEvidence: async () => null,
              onCompleteEvidence: async () => true,
              canOpenConversation: () => false,
              renderConversation: () => null,
              apiBaseUrl: 'https://fixture.test',
              imageHeaders: {},
              onNavigationState: () => undefined,
            }),
          ),
        ),
      ),
    );
    if (process.env.FE_BROWSER_REPORT_DIR) {
      const directory = resolve(process.env.FE_BROWSER_REPORT_DIR);
      await mkdir(directory, { recursive: true });
      const font = await readFile(
        'packages/ui/node_modules/@expo-google-fonts/roboto-condensed/400Regular/RobotoCondensed_400Regular.ttf',
      );
      const filename = `mobile-${value.status}-${activity.routingReason ?? 'legacy'}-${options.roles ? 'readonly' : options.dispatcher ? 'desk' : 'staff'}-${options.locale ?? 'vi'}.html`;
      await writeFile(
        resolve(directory, filename),
        `<!doctype html><html lang="${options.locale ?? 'vi'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${uiConfig.getCSS()}
@font-face{font-family:"Roboto Condensed";src:url(data:font/ttf;base64,${font.toString('base64')})}body{margin:0;background:white}main{display:flex;flex-direction:column;width:100%;min-height:100vh;padding-top:16px}</style><main>${markup}</main></html>`,
      );
    }
    return markup;
  } finally {
    queryClient.clear();
  }
}

describe('staff task detail routing presentation', () => {
  it('uses the server claim answer for ordinary tasks without mirroring actor roles', async () => {
    const allowed = await render(event, {
      status: 'broadcasted',
      roles: ['receptionist'],
      taskOverride: { canClaim: true },
    });
    expect(allowed).toContain('Nhận việc');
    const denied = await render(event, {
      status: 'broadcasted',
      roles: ['housekeeper'],
      taskOverride: { canClaim: false },
    });
    expect(denied).not.toContain('Nhận việc');
  });

  it('uses the escalated revision even with a fresh waiting timeline cached and no lastEditedAt', async () => {
    const html = await render(event, { cachedWaitingRevision: true });
    expect(task.lastEditedAt).toBeUndefined();
    expect(html).toContain('vì quá 17 phút chưa ai nhận');
    expect(html).toContain('Quá 17 phút chưa ai nhận');
  });
  it.each([
    [event, 'vì quá 17 phút chưa ai nhận', 'Quá 17 phút chưa ai nhận'],
    [
      { ...event, routingReason: null, routingThresholdMinutes: null },
      'vì quá thời gian chờ mà chưa ai nhận',
      'Quá thời gian chờ, chưa ai nhận',
    ],
    [
      { ...event, routingReason: 'no_staff_on_duty', routingThresholdMinutes: null },
      'vì không có nhân viên đang trong ca',
      'Không có nhân viên trong ca',
    ],
    [
      { ...event, action: 'release', routingReason: 'release', routingThresholdMinutes: null },
      'được trả lại cho lễ tân điều phối',
      'Nhân viên trả lại việc',
    ],
  ])('renders the box and timeline from the same cause', async (activity, explanation, line) => {
    const html = await render(activity);
    expect(html).toContain(explanation);
    expect(html).toContain(line);
    expect(html).not.toContain('>Nhận việc<');
  });
  it('keeps reception free of the staff explanation while showing the timeline reason', async () => {
    const html = await render(event, { dispatcher: true });
    expect(html).not.toContain('bạn chưa thể tự nhận');
    expect(html).toContain('Quá 17 phút chưa ai nhận');
  });
  it('leaves read-only reception unchanged', async () => {
    const html = await render(event, { roles: ['receptionist'], dispatcher: false });
    expect(html).not.toContain('bạn chưa thể tự nhận');
    expect(html).toContain('Quá 17 phút chưa ai nhận');
  });
  it.each([
    'broadcasted',
    'claimed',
    'force_assigned',
    'completed',
    'cancelled_by_guest',
    'cancelled_by_reception',
  ] as const)('hides the box for %s', async (status) => {
    expect(await render(event, { status })).not.toContain('bạn chưa thể tự nhận');
  });
  it.each([
    ['en', 'within 17 minutes', 'Unclaimed for over 17 minutes'],
    ['ko', '17분 동안 아무도 수락하지 않아', '17분 넘게 수락한 직원 없음'],
  ] as const)('translates the rendered explanation and timeline to %s', async (locale, explanation, line) => {
    const html = await render(event, { locale });
    expect(html).toContain(explanation);
    expect(html).toContain(line);
    expect(html).not.toContain('bạn chưa thể tự nhận');
  });
});

describe('checkout inspection self-assignment menu', () => {
  it('shows Giao cho tôi for an unclaimed inspection authorized by the backend', async () => {
    const html = await render(event, {
      taskOverride: { origin: 'checkout_inspection', status: 'broadcasted', canClaim: true },
    });
    expect(html).toContain('aria-label="Giao cho tôi"');
    expect(html).toContain('aria-haspopup="dialog"');
  });
  it('hides Giao cho tôi once another staff member holds the task', async () => {
    const html = await render(event, {
      taskOverride: { origin: 'checkout_inspection', status: 'claimed', ownerStaffId: 'housekeeper', canClaim: false },
    });
    expect(html).not.toContain('aria-label="Giao cho tôi"');
  });
  it('does not infer claim eligibility from the receptionist role', async () => {
    const html = await render(event, {
      taskOverride: { origin: 'checkout_inspection', status: 'broadcasted', canClaim: false },
    });
    expect(html).not.toContain('aria-label="Giao cho tôi"');
  });
});
