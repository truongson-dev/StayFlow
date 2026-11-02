import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UIProvider } from '@di/ui';
import type { TaskActivity } from '@repo/entities/task';
import { expect, it, vi } from 'vitest';
import { RequestHistory } from './request-history';

vi.mock('@/shared/lib', () => ({
  formatTime: (value: string) => value,
  useGuestText: () => ({ t: (key: string) => key, locale: 'vi' }),
}));
vi.mock('@/shared/platform', () => ({ useGuestViewport: () => ({ height: 568, width: 320 }) }));
vi.stubGlobal('React', React);
const events: TaskActivity[] = [
  {
    id: 'sent',
    action: 'created',
    actorStaffId: null,
    actorReservationId: 'stay',
    details: {},
    occurredAt: '2026-10-15T08:00:00Z',
  },
  {
    id: 'received',
    action: 'claim',
    actorStaffId: 'staff',
    actorReservationId: null,
    details: {},
    occurredAt: '2026-10-15T08:05:00Z',
  },
];
function render(items: readonly TaskActivity[], state: { loading?: boolean; failed?: boolean } = {}) {
  return renderToStaticMarkup(
    React.createElement(
      UIProvider,
      null,
      React.createElement(RequestHistory, {
        events: items,
        loading: state.loading ?? false,
        failed: state.failed ?? false,
        retry: vi.fn(),
      }),
    ),
  );
}
it('shows only factual event labels, original times and icons in the supplied order', () => {
  const markup = render(events);
  expect(markup).toContain('Đã gửi yêu cầu');
  expect(markup).toContain('Nhân viên đã nhận');
  expect(markup.indexOf('data-history-event-id="sent"')).toBeLessThan(
    markup.indexOf('data-history-event-id="received"'),
  );
  for (const event of events) expect(markup).toContain(event.occurredAt);
  expect(markup.match(/<svg\b/g)).toHaveLength(2);
  expect(markup).not.toContain('Đã hoàn thành');
  expect(markup).not.toContain('Trang tiếp');
});
it('bounds a long history with a reachable pager rather than rendering every event', () => {
  const markup = render(Array.from({ length: 12 }, (_, index) => ({ ...events[0]!, id: `event-${index}` })));
  expect(markup.match(/data-history-event-id=/g)?.length).toBeLessThan(12);
  expect(markup).toContain('Trang trước');
  expect(markup).toContain('Trang tiếp');
  expect(markup).not.toContain('event-11');
});
it('keeps loading and failure distinct from a genuinely empty timeline', () => {
  expect(render([], { loading: true })).toContain('Đang tải tiến độ');
  expect(render([], { failed: true })).toContain('Chưa tải được lịch sử xử lý.');
  expect(render([])).toContain('Chưa có cập nhật tiến độ.');
  expect(render([], { failed: true })).not.toContain('Chưa có cập nhật tiến độ.');
});
