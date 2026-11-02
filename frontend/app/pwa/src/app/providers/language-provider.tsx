'use client';

import { useEffect, useSyncExternalStore, type PropsWithChildren } from 'react';
import { I18nProvider } from '@repo/shared/i18n';
import { translateGuest, uiI18n } from '@/shared/lib';
import { basePath } from '../config';
import {
  applyDocumentLanguage,
  getGuestLanguage,
  getServerGuestLanguage,
  subscribeGuestLanguage,
} from '@/shared/platform';

/**
 * The platform store is the source of truth; the i18n instance and document follow it. The server snapshot is
 * Vietnamese, so hydration matches the server output before the guest's language applies.
 */
export function LanguageProvider({ children }: PropsWithChildren) {
  const language = useSyncExternalStore(subscribeGuestLanguage, getGuestLanguage, getServerGuestLanguage);
  useEffect(() => {
    void uiI18n.changeLanguage(language);
    applyDocumentLanguage(language);
  }, [language]);
  return (
    <I18nProvider i18n={uiI18n}>
      {/* React places these in the document head, on the server and after each language change. */}
      <link rel="manifest" href={`${basePath}/manifest.webmanifest?lang=${language}`} />
      <title>{translateGuest(language, 'StayFlow · Dịch vụ khách')}</title>
      <meta
        name="description"
        content={translateGuest(language, 'Gọi dịch vụ và theo dõi yêu cầu trong kỳ lưu trú.')}
      />
      {children}
    </I18nProvider>
  );
}
