import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EraseGuestIllustration } from '../assets/illustrations/erase-guest.web';
import { UIProvider } from '../provider';
import { ErasePersonDialog } from './erase-person-dialog.web';

const render = (busy: boolean) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(ErasePersonDialog, {
        title: 'Xóa thông tin khách?',
        description: 'Dành cho khách yêu cầu xóa thông tin cá nhân của mình.',
        warning: 'Không thể khôi phục sau khi xóa.',
        confirmLabel: 'Xóa thông tin',
        busyLabel: 'Đang xóa…',
        cancelLabel: 'Hủy',
        busy,
        onConfirm: () => undefined,
        onCancel: () => undefined,
      }),
    ),
  );

describe('ErasePersonDialog', () => {
  it('words the request, the one-way warning and exactly two actions, with no close button of its own', () => {
    const markup = render(false);
    for (const text of [
      'Xóa thông tin khách?',
      'Dành cho khách yêu cầu xóa thông tin cá nhân của mình.',
      'Không thể khôi phục sau khi xóa.',
      'Xóa thông tin',
      'Hủy',
    ])
      expect(markup).toContain(text);
    expect(markup).not.toContain('aria-label="Hủy"');
    expect(markup.match(/<button/g)).toHaveLength(2);
  });

  it('locks both actions and says what is happening while the erasure is in flight', () => {
    const markup = render(true);
    expect(markup).toContain('Đang xóa…');
    expect(markup).not.toContain('>Xóa thông tin<');
    expect(markup.match(/<button[^>]*disabled/g)).toHaveLength(2);
  });
});

describe('EraseGuestIllustration', () => {
  it('is decorative and holds still for people who ask for reduced motion', () => {
    const markup = renderToStaticMarkup(createElement(EraseGuestIllustration));
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*animation: none/);
  });
});
