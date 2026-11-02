import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GuestCheckout, type GuestCheckoutRequest } from './guest-checkout';

beforeAll(() => vi.stubGlobal('React', React));
afterAll(() => vi.unstubAllGlobals());

vi.mock('@di/ui', () => ({
  Button: ({ children, disabled }: { children: React.ReactNode; disabled?: boolean }) =>
    createElement('button', { disabled }, children),
  Text: ({ children, role }: { children: React.ReactNode; role?: string }) => createElement('p', { role }, children),
  YStack: ({ children }: { children: React.ReactNode }) => createElement('div', null, children),
  XStack: ({ children }: { children: React.ReactNode }) => createElement('div', null, children),
  Card: ({ children }: { children: React.ReactNode }) => createElement('section', null, children),
  Spinner: () => null,
  ToastNotice: ({ children }: { children: React.ReactNode }) => createElement('p', { role: 'alert' }, children),
  CheckCircle: () => null,
  Clipboard: () => null,
  Clock: () => null,
  KeyRound: () => null,
  ClipboardPen: () => null,
  Send: () => null,
  UserRound: () => null,
  UnderlineChoice: () => null,
  LogOut: () => null,
}));
vi.mock('@di/ui/progress-steps.web', () => ({ ProgressSteps: () => null }));
vi.mock('@di/ui/option-dialog.web', () => ({ ContentDialog: () => null }));
vi.mock('@di/ui/checkin-journey.web', () => ({ CheckinJourneyIllustration: () => null }));
vi.mock('@di/ui/service-state.web', () => ({ ServiceStateIllustration: () => null }));
vi.mock('@/shared/platform', () => ({ useGuestViewport: () => ({ height: 568, width: 320 }) }));
vi.mock('@/shared/lib', () => ({ useGuestText: () => ({ t: (text: string) => text, message: () => '' }) }));

function render(overrides: Partial<GuestCheckoutRequest>) {
  return renderToStaticMarkup(
    createElement(GuestCheckout, {
      checkout: {
        pending: false,
        requested: false,
        byReception: false,
        failure: null,
        detail: null,
        request: vi.fn(),
        ...overrides,
      },
    }),
  );
}

it('does not offer another checkout while the current stay status is still loading', () => {
  const html = render({ loading: true });
  expect(html).toContain('Đang tải trạng thái trả phòng…');
  expect(html).not.toContain('Yêu cầu trả phòng');
});
it('offers a status retry instead of a checkout submission when the read fails', () => {
  const html = render({ readError: true, refresh: vi.fn() });
  expect(html).toContain('Chưa đọc được trạng thái trả phòng. Vui lòng thử lại.');
  expect(html).toContain('Thử lại');
  expect(html).not.toContain('Yêu cầu trả phòng');
});
it('keeps a known reception checkout visible when its background refresh fails', () => {
  const html = render({ requested: true, byReception: true, readError: true, refresh: vi.fn() });
  expect(html).toContain('Lễ tân đang làm thủ tục trả phòng cho bạn.');
  expect(html).toContain('Thử lại');
  expect(html).not.toContain('Yêu cầu trả phòng');
});
it('offers checkout after a successful read confirms none has started', () => {
  expect(render({ loading: false, readError: false })).toContain('Yêu cầu trả phòng');
});
it('keeps a closed-stay explanation inline and offers no checkout submission', () => {
  const html = render({ failure: 'closed' });
  expect(html).toContain('role="alert"');
  expect(html).toContain('Lưu trú này hiện không thể yêu cầu trả phòng. Vui lòng liên hệ lễ tân.');
  expect(html).not.toContain('<button');
});
it('points an unavailable stay to reception without offering checkout', () => {
  const html = render({ failure: 'unavailable' });
  expect(html).toContain('Khi muốn trả phòng, vui lòng liên hệ lễ tân.');
  expect(html).not.toContain('<button');
});
