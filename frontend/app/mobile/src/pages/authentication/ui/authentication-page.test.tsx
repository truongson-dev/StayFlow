import { createElement, type PropsWithChildren } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../../../shared/mobile-ui';
import { createI18n, I18nProvider } from '@repo/shared/i18n';
import { mobileCatalogs, mobileNamespace } from '../../../shared/lib';
import { AuthenticationPage, type AuthenticationPageProps } from './authentication-page';

vi.mock('../../../shared/lib/keyboard', () => ({ dismissKeyboard: vi.fn(), useKeyboardVisible: () => false }));
vi.mock('../../../shared/lib/app-state', () => ({
  isAppInBackground: vi.fn(),
  subscribeAppForeground: vi.fn(),
  useAppForeground: vi.fn(),
}));
// The shell owns device layout, covered by native journeys; render the real page and LoginPanel here.
vi.mock('../../../widgets/auth-shell', () => ({
  AuthShell: ({ children }: PropsWithChildren) => children,
}));

const noop = () => {};
const props: AuthenticationPageProps = {
  step: 'sign-in',
  fields: { email: 'staff@example.test', password: '', recoveryEmail: '', code: '', newPassword: '', confirmation: '' },
  rememberEmail: false,
  busy: false,
  verifying: false,
  notice: null,
  resendSeconds: 0,
  submittable: true,

  passwordValid: false,
  passwordMatches: false,
  error: { key: 'Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.' },
  onField: noop,
  onRememberEmail: noop,
  onSubmit: noop,
  onBack: noop,
  onForgotPassword: noop,
  onResend: noop,
};

describe('mobile login rejection presentation', () => {
  it('renders credential rejection as a visible alert on the real login form, without an OTP form', () => {
    const i18n = createI18n({ [mobileNamespace]: mobileCatalogs }, 'vi');
    const markup = renderToStaticMarkup(
      createElement(UIProvider, null, createElement(I18nProvider, { i18n }, createElement(AuthenticationPage, props))),
    );
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('Email hoặc mật khẩu không đúng. Vui lòng kiểm tra lại.');
    expect(markup).toContain('sign-in-email');
    expect(markup).not.toContain('auth-code');
    expect(markup).not.toContain('Không thể kết nối đến máy chủ');
  });
});

describe('mobile login code step', () => {
  const render = (overrides: Partial<AuthenticationPageProps>) => {
    const i18n = createI18n({ [mobileNamespace]: mobileCatalogs }, 'vi');
    const page = createElement(AuthenticationPage, {
      ...props,
      step: 'verify-login',
      error: null,
      fields: { ...props.fields, code: '004219' },
      ...overrides,
    });
    return renderToStaticMarkup(createElement(UIProvider, null, createElement(I18nProvider, { i18n }, page)));
  };

  it('says the code is being verified only while it is checked, not while a new code is sent', () => {
    expect(render({ busy: true, verifying: true })).toContain('Đang xác minh…');
    expect(render({ busy: true, verifying: false })).not.toContain('Đang xác minh…');
  });
});
