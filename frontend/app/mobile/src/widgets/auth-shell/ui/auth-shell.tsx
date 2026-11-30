import { useState, useSyncExternalStore, type PropsWithChildren, type ReactNode } from 'react';
import { LoginShell, ToastNotice, ArrowLeft, Button } from '../../../shared/mobile-ui';
import { localeLabels, locales } from '@repo/shared/i18n';
import { useMobileText } from '../../../shared/lib';
import {
  appVersion,
  getAppLanguage,
  setAppLanguage,
  subscribeAppLanguage,
  openPrivacyPolicy,
  openTermsOfUse,
} from '../../../shared/platform';

export function AuthShell({
  children,
  welcome,
  brandedWelcome = false,
  subtitle,
  busy,
  helpOpen,
  onHelp,
  onBack,
  update,
}: PropsWithChildren<{
  welcome: boolean;
  brandedWelcome?: boolean;
  subtitle?: string;
  busy: boolean;
  helpOpen: boolean;
  onHelp: (open: boolean) => void;
  onBack: () => void;
  /** "Phiên bản X · Kiểm tra cập nhật" (the app's update monitor). */
  update?: ReactNode;
}>) {
  const { t, errorText } = useMobileText();
  const language = useSyncExternalStore(subscribeAppLanguage, getAppLanguage);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [languageFailed, setLanguageFailed] = useState(false);
  const [linkError, setLinkError] = useState<unknown>(null);
  const openDocument = (open: () => Promise<unknown>) => {
    setLinkError(null);
    void open().catch(setLinkError);
  };
  return (
    <LoginShell
      version={appVersion}
      update={update}
      subtitle={subtitle}
      welcome={
        brandedWelcome
          ? {
              title: t('Vận hành trong tầm tay'),
              subtitle: t('Đăng nhập để quản lý công việc và phối hợp cùng đội ngũ.'),
              agreement: t('Bằng việc “Đăng nhập”, tôi đồng ý với'),
              agreementSuffix: t('của StayFlow.'),
            }
          : undefined
      }
      locale={language}
      languages={locales.map((value) => ({ value, label: localeLabels[value] }))}
      helpOpen={helpOpen}
      languageOpen={languageOpen}
      onHelp={() => onHelp(!helpOpen)}
      onLanguageMenu={() => setLanguageOpen((open) => !open)}
      onLanguageDismiss={() => setLanguageOpen(false)}
      onLocale={(value) => {
        setLanguageFailed(false);
        setAppLanguage(value).then(
          () => setLanguageOpen(false),
          () => setLanguageFailed(true),
        );
      }}
      onTerms={() => openDocument(openTermsOfUse)}
      onPrivacy={() => openDocument(openPrivacyPolicy)}
      labels={{
        language: t('Chọn ngôn ngữ'),
        help: t('Trợ giúp'),
        helpDescription: t('Liên hệ quản trị khách sạn để được hỗ trợ tài khoản.'),
        close: t('Đóng'),
        terms: t('Điều khoản sử dụng'),
        privacy: t('Chính sách bảo mật'),
      }}
      feedback={
        <>
          {languageFailed && <ToastNotice tone="error">{t('Không thể lưu tùy chọn trên thiết bị này.')}</ToastNotice>}
          {Boolean(linkError) && (
            <ToastNotice tone="error" eventKey={linkError}>
              {errorText(linkError)}
            </ToastNotice>
          )}
        </>
      }
    >
      {!welcome && (
        <Button intent="ghost" alignSelf="flex-start" disabled={busy} onPress={onBack}>
          <ArrowLeft size={20} />
          {t('Đăng nhập')}
        </Button>
      )}
      {children}
    </LoginShell>
  );
}
