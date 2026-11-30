import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LoginVerificationPanel, UIProvider, VerifyCodeButton, type LoginVerificationPanelProps } from '../index';

// The provider's theme style sheet is dropped so only the component's own markup is checked.
const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element)).replace(/<style[\s\S]*?<\/style>/g, '');
const button = (markup: string) => markup.match(/<button[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '';
// The element that directly holds a label, so its text styling can be compared.
const holder = (markup: string, label: string) =>
  markup.match(new RegExp(`<(\\w+)[^>]*>${label}</\\1>`))?.[0].replace(label, '');
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('one-time code action', () => {
  it("shows the caller's label until the code is checked", () => {
    const markup = button(render(createElement(VerifyCodeButton, { verifying: false }, 'Xác nhận')));
    expect(text(markup)).toBe('Xác nhận');
    expect(markup).not.toMatch(/aria-busy="true"|aria-disabled="true"|role="progressbar"/);
  });

  it('is busy with a spinner and the shared verifying copy, styled like its label, while the code is checked', () => {
    for (const intent of [undefined, 'danger'] as const) {
      const markup = button(render(createElement(VerifyCodeButton, { verifying: true, intent }, 'Xác nhận')));
      expect(text(markup)).toBe('Đang xác minh…');
      expect(markup).toMatch(/aria-busy="true"/);
      expect(markup).toMatch(/aria-disabled="true"/);
      expect(markup).toMatch(/role="progressbar"/);
      const idle = button(render(createElement(VerifyCodeButton, { verifying: false, intent }, 'Xác nhận')));
      expect(holder(markup, 'Đang xác minh…')).toBe(holder(idle, 'Xác nhận'));
    }
  });
});

describe('login verification panel', () => {
  const props: LoginVerificationPanelProps = {
    title: 'Xác minh đăng nhập',
    subtitle: '',
    email: 'staff@example.test',
    code: '004219',
    length: 6,
    busy: false,
    verifying: false,
    labels: {
      back: 'Đăng nhập',
      code: 'Mã xác minh',
      submit: 'Xác minh',
      pending: 'Đang xử lý',
      resend: 'Gửi lại',
      changeAccount: 'Quay lại đăng nhập',
    },
    onCode: () => {},
    onSubmit: () => {},
    onBack: () => {},
    onResend: () => {},
    onChangeAccount: () => {},
  };
  const submit = (overrides: Partial<LoginVerificationPanelProps>) =>
    text(
      render(createElement(LoginVerificationPanel, { ...props, ...overrides })).match(
        /<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>/,
      )?.[0] ?? '',
    );

  it('says the code is being verified only while it is, and keeps the pending label for a resend', () => {
    expect(submit({})).toBe('Xác minh');
    expect(submit({ busy: true, verifying: true })).toBe('Đang xác minh…');
    expect(submit({ busy: true })).toBe('Đang xử lý');
  });
});
