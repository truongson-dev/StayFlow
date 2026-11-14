import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { UIProvider } from '../theme';
import { LoginShell } from './login-shell';

const languages = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
  { value: 'ko', label: '한국어' },
] as const;

function render(open: boolean, welcome = false, keyboardVisible = false) {
  return renderToStaticMarkup(
    createElement(
      UIProvider,
      null,
      createElement(LoginShell, {
        locale: 'vi',
        subtitle: 'Vận hành trong tầm tay',
        languages,
        languageOpen: open,
        helpOpen: false,
        labels: {
          language: 'Chọn ngôn ngữ',
          help: 'Trợ giúp',
          helpDescription: 'Liên hệ quản trị',
          close: 'Đóng',
          terms: 'Điều khoản sử dụng',
          privacy: 'Chính sách bảo mật',
        },
        onLanguageMenu: vi.fn(),
        onLanguageDismiss: vi.fn(),
        onLocale: vi.fn(),
        onHelp: vi.fn(),
        welcome: welcome
          ? {
              title: 'Vận hành trong tầm tay',
              subtitle: 'Đăng nhập để tiếp tục.',
              agreement: 'Đồng ý với',
              agreementSuffix: 'của StayFlow.',
            }
          : undefined,
        keyboardVisible,
        children: null,
      }),
    ),
  );
}

describe('login language picker', () => {
  it('opens a language-only single-choice popup', () => {
    const markup = render(true);

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('role="radiogroup"');
    expect(markup.match(/role="radio"/g)).toHaveLength(3);
    expect(markup.match(/aria-checked="(true|false)"/g)).toEqual([
      'aria-checked="true"',
      'aria-checked="false"',
      'aria-checked="false"',
    ]);
    expect(markup).toContain('Tiếng Việt');
    expect(markup).toContain('English');
    expect(markup).toContain('한국어');
    expect(markup).not.toContain('Quốc gia');
  });

  it('keeps the popup out of the layout while it is closed', () => {
    expect(render(false)).not.toContain('role="radiogroup"');
  });
});

describe('login hospitality hero', () => {
  it('keeps the DiiD brand mark in the welcome header', () => {
    const markup = render(false, true);

    expect(markup).toContain('alt="DiiD"');
    expect(markup).toContain('>StayFlow<');
    expect(markup.match(/Vận hành trong tầm tay/g)).toHaveLength(1);
  });

  it('renders the replacement hotel and task illustrations', () => {
    const markup = render(false, true);
    expect(markup).toContain('data-testid="login-hotel-illustration"');
    expect(markup).toContain('data-testid="login-task-illustration"');
  });

  it('keeps compact clearance below the header while the native keyboard owns the viewport', () => {
    const markup = render(false, true, true);
    expect(markup).toContain('height:24px');
    expect(markup).not.toContain('StayFlow · Vận hành trong tầm tay');
    expect(markup).toContain('Đồng ý với');
    expect(markup).toContain('Điều khoản sử dụng');
    expect(markup).toContain('Chính sách bảo mật');
  });
});
