import { getAppVersion } from '@/shared/platform';
import type { PropsWithChildren, ReactNode } from 'react';
import { LoginShell } from '@di/ui';
import { DesktopPresentation } from '@di/ui/desktop.web';
import { localeLabels, locales, type Locale } from '@repo/shared/i18n';
import { translateUi } from '@/shared/lib';

interface AuthShellProps extends PropsWithChildren {
  hotelName: string;
  subtitle?: string;
  compactHeader?: boolean;
  locale: Locale;
  helpOpen: boolean;
  languageOpen: boolean;
  onHelp: () => void;
  onLanguageMenu: () => void;
  onLocale: (locale: Locale) => void;
  /** "Phiên bản X · Kiểm tra cập nhật" (the app's update monitor). */
  update?: ReactNode;
}

export function AuthShell({
  children,
  hotelName,
  subtitle,
  locale,
  helpOpen,
  languageOpen,
  onHelp,
  onLanguageMenu,
  onLocale,
  update,
}: AuthShellProps) {
  return (
    <DesktopPresentation density="comfortable">
      <LoginShell
        version={getAppVersion()}
        update={update}
        subtitle={subtitle}
        termsHref="https://room.diid.vn/landing-page/dieu-khoan-su-dung#dinh-nghia"
        privacyHref="https://room.diid.vn/landing-page/chinh-sach-bao-mat#gioi-thieu"
        hotelName={hotelName}
        locale={locale}
        languages={locales.map((value) => ({ value, label: localeLabels[value] }))}
        helpOpen={helpOpen}
        languageOpen={languageOpen}
        onHelp={onHelp}
        onLanguageMenu={onLanguageMenu}
        onLocale={onLocale}
        labels={{
          language: translateUi('Chọn ngôn ngữ'),
          help: translateUi('Trợ giúp'),
          helpDescription: translateUi('Liên hệ quản trị khách sạn để được hỗ trợ tài khoản.'),
          close: translateUi('Đóng'),
          terms: translateUi('Điều khoản sử dụng'),
          privacy: translateUi('Chính sách bảo mật'),
        }}
      >
        {children}
      </LoginShell>
    </DesktopPresentation>
  );
}
