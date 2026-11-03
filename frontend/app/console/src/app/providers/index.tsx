'use client';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { observeClientErrors } from '@repo/shared/api';
import { createConsoleRuntime, type ConsoleRuntime } from './runtime';
import { consoleTelemetry } from './client-telemetry';
import { useServerInsertedHTML } from 'next/navigation';
import { UIProvider, createDesktopUIConfig } from '@di/ui';
import { I18nProvider, translate } from '@repo/shared/i18n';
import { applyDocumentLanguage, createConsoleStorage } from '@/shared/platform';
import { consoleI18n, consoleNamespace, useLocale } from '@/shared/i18n';
import { desktopFontCSS, DesktopPresentation } from '@di/ui/desktop.web';
const desktopUIConfig = createDesktopUIConfig();
const RuntimeContext = createContext<ConsoleRuntime | null>(null);
export function useConsoleRuntime() {
  return useContext(RuntimeContext);
}
export function ConsoleProvider({ children }: PropsWithChildren) {
  const [runtime, setRuntime] = useState<ConsoleRuntime | null>(null);
  const locale = useLocale();
  // The chosen language reaches the i18n instance after hydration, so the first client render matches the server.
  useEffect(() => {
    void consoleI18n.changeLanguage(locale);
    applyDocumentLanguage(locale, translate(consoleI18n, consoleNamespace, 'Console quản trị khách sạn', [], locale));
  }, [locale]);
  useEffect(() => {
    const telemetry = consoleTelemetry(window.location.origin);
    const value = createConsoleRuntime(window.location.origin, { storage: createConsoleStorage(), telemetry });
    const stopObserving = observeClientErrors(telemetry, window);
    value.connect();
    const stopUpdates = value.updates.connect();
    setRuntime(value);
    return () => {
      stopObserving();
      stopUpdates();
      value.dispose();
    };
  }, []);
  useServerInsertedHTML(() => <style dangerouslySetInnerHTML={{ __html: desktopUIConfig.getCSS() }} />);
  return (
    <I18nProvider i18n={consoleI18n}>
      <UIProvider toastPlacement="top-right" config={desktopUIConfig}>
        <style>{desktopFontCSS}</style>
        <DesktopPresentation density="compact">
          {runtime ? (
            <RuntimeContext.Provider value={runtime}>
              <QueryClientProvider client={runtime.queryClient}>{children}</QueryClientProvider>
            </RuntimeContext.Provider>
          ) : null}
        </DesktopPresentation>
      </UIProvider>
    </I18nProvider>
  );
}
