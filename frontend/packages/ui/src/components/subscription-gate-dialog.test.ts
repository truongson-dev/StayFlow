import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SubscriptionGateDialog, UIProvider } from '../index';

const render = (onSwitch?: () => void) =>
  renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(SubscriptionGateDialog, {
        title: 'Cơ sở chưa có gói sử dụng',
        body: 'Các tính năng đang tạm khóa.',
        chooseLabel: 'Chọn gói',
        switchLabel: 'Đổi cơ sở',
        signOutLabel: 'Đăng xuất',
        onChoose: () => undefined,
        onSwitch,
        onSignOut: () => undefined,
      }),
    ),
  );

describe('SubscriptionGateDialog', () => {
  it('offers the hotel switch only when the app supplies it', () => {
    expect(render()).not.toContain('Đổi cơ sở');
    const markup = render(() => undefined);
    expect(markup).toContain('Đổi cơ sở');
    expect(markup).toContain('Chọn gói');
    expect(markup).toContain('Đăng xuất');
  });
});
