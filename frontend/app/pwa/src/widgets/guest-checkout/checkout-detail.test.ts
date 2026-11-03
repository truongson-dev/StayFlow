import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { GuestCheckoutStatus } from '@repo/entities/booking';
import { CheckoutDetail } from './checkout-detail';

beforeAll(() => vi.stubGlobal('React', React));
afterAll(() => vi.unstubAllGlobals());
vi.mock('@di/ui', () => {
  const box = ({ children, role }: { children: React.ReactNode; role?: string }) =>
    createElement('div', { role }, children);
  return {
    Button: box,
    Text: box,
    Card: box,
    XStack: box,
    YStack: box,
    UnderlineChoice: () => null,
    CheckCircle: () => null,
    Clipboard: () => null,
    Clock: () => null,
    KeyRound: () => null,
    ClipboardPen: () => null,
    Send: () => null,
    UserRound: () => null,
  };
});
vi.mock('@di/ui/progress-steps.web', () => ({
  ProgressSteps: ({ steps }: { steps: { label: string }[] }) =>
    createElement(
      'ol',
      null,
      steps.map((step) => createElement('li', { key: step.label }, step.label)),
    ),
}));
vi.mock('@di/ui/service-state.web', () => ({ ServiceStateIllustration: () => null }));
vi.mock('@/shared/lib', () => ({
  useGuestText: () => ({ t: (text: string) => text, locale: 'vi' }),
  formatTime: () => '10:00',
}));
const at = '2026-10-15T03:00:00Z';
const progress: NonNullable<GuestCheckoutStatus['progress']> = {
  scope: 'BOOKING',
  inspectionRequired: true,
  inspectionCompletedAt: null,
  chargesRecordedAt: null,
  invoicePrintedAt: null,
  keyReturnedAt: null,
  finalizedAt: null,
};
function render(
  update: Partial<NonNullable<GuestCheckoutStatus['progress']>> = {},
  chat: GuestCheckoutStatus['chat'] = null,
) {
  const conversation = vi.fn(() => createElement('textarea', { 'aria-label': 'Message' }));
  const html = renderToStaticMarkup(
    createElement(CheckoutDetail, {
      status: { initiatedAt: at, triggerSource: 'GUEST', progress: { ...progress, ...update }, chat },
      active: true,
      renderConversation: conversation,
    }),
  );
  return { html, conversation };
}
it('does not offer a composer until a receptionist owns the checkout', () => {
  const { html, conversation } = render();
  expect(html).toContain('Chờ lễ tân phụ trách');
  expect(html).toContain('Bạn có thể nhắn tin ngay khi lễ tân nhận yêu cầu trả phòng.');
  expect(conversation).not.toHaveBeenCalled();
  expect(html).not.toContain('textarea');
});
it('shows room-only checkout without inventing charge or key milestones', () => {
  const { html } = render({ scope: 'ROOM' });
  expect(html).toContain('Kiểm tra phòng');
  expect(html).toContain('Lễ tân xác nhận');
  expect(html).not.toContain('Chốt chi phí');
  expect(html).not.toContain('Trả chìa khóa');
});
it('does not announce completion until reception finalizes even after charges and key', () => {
  const { html } = render({ inspectionCompletedAt: at, chargesRecordedAt: at, keyReturnedAt: at });
  expect(html).toContain('Lễ tân đang hoàn tất thủ tục trả phòng cho bạn.');
  expect(html).not.toContain('Thủ tục trả phòng đã hoàn tất.');
});
it('uses the assigned receptionist and injected conversation instead of a task assignee', () => {
  const { html, conversation } = render(
    {},
    { channelId: 'checkout-channel', receptionist: { id: 'reception', name: 'Lễ tân An' }, readOnly: false },
  );
  expect(html).toContain('Lễ tân An');
  expect(html).toContain('Lễ tân phụ trách trả phòng');
  expect(conversation).toHaveBeenCalledWith(false);
});
it('omits inspection when disabled and treats invoice as an optional record', () => {
  const { html } = render({ inspectionRequired: false, invoicePrintedAt: at });
  expect(html).not.toContain('Kiểm tra phòng');
  expect(html).toContain('Hóa đơn đã được in lúc');
  expect(html).toContain('Lễ tân đang tổng hợp chi phí');
});
