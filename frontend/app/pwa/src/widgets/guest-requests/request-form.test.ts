import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UIProvider } from '@di/ui';
import { expect, it, vi } from 'vitest';
import { RequestForm } from './request-form';

vi.mock('@/shared/lib', () => ({
  useGuestText: () => ({ t: (key: string) => key, message: String, locale: 'vi' }),
}));
// A short screen, as when the keyboard is open: the form must scroll, not swap its text box for a popup.
vi.mock('@/shared/platform', () => ({
  useGuestViewport: () => ({ height: 300, width: 390 }),
  createAttachmentPreview: vi.fn(),
  filesFromInput: vi.fn(() => []),
}));
vi.stubGlobal('React', React);

const submission = {
  pending: false,
  createdId: undefined,
  error: undefined,
  detail: undefined,
  submit: vi.fn(),
  reset: vi.fn(),
} as unknown as Parameters<typeof RequestForm>[0]['submission'];
const process = { shown: vi.fn(), begun: vi.fn(), back: vi.fn() };
const render = () =>
  renderToStaticMarkup(
    React.createElement(
      UIProvider,
      null,
      React.createElement(RequestForm, { submission, process, onCreated: vi.fn(), onBackToServices: vi.fn() }),
    ),
  );

it('always types the request content in an inline textarea, even on a short screen', () => {
  const markup = render();
  expect(markup).toMatch(/<textarea[^>]*id="request-content"/);
  expect(markup).toContain('0/10000');
  expect(markup).toContain('Ví dụ: Tôi cần thêm hai khăn tắm.');
  // No summary button, popup title or popup-only copy stands in for the textarea.
  expect(markup).not.toContain('Nhập nội dung');
  expect(markup).not.toContain('Sửa nội dung');
  expect(markup).not.toContain('Chỉnh sửa nội dung yêu cầu');
  expect(markup).toContain('Gửi yêu cầu');
});

it('lets the form body scroll so the focused field and Send stay reachable', () => {
  const markup = render();
  const body = markup.match(/<div[^>]*data-testid="new-request-body"[^>]*>/)?.[0] ?? '';
  expect(body).toContain('overflow-y:auto');
  expect(markup.indexOf('data-testid="new-request-body"')).toBeLessThan(markup.indexOf('id="request-content"'));
  expect(markup.indexOf('id="request-content"')).toBeLessThan(markup.lastIndexOf('Gửi yêu cầu'));
});
