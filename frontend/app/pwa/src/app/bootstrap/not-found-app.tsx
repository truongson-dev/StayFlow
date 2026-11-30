'use client';
import { GuestNotFoundPage } from '@/pages/not-found';
import { useGuestTheme } from '@/shared/platform';
import { LanguageProvider } from '../providers';
import { UIRegistry } from '../providers/ui-registry';

export function NotFoundApp() {
  const theme = useGuestTheme();
  return (
    <LanguageProvider>
      <UIRegistry theme={theme}>
        <GuestNotFoundPage />
      </UIRegistry>
    </LanguageProvider>
  );
}
