'use client';

import { useEffect, useRef, useState } from 'react';

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Browser installation affordance for the online guest app. */
export function usePwaLifecycle() {
  const [installAvailable, setInstallAvailable] = useState(false);
  const installPrompt = useRef<InstallPrompt | null>(null);
  useEffect(() => {
    const onInstall = (event: Event) => {
      event.preventDefault();
      installPrompt.current = event as InstallPrompt;
      setInstallAvailable(true);
    };
    const onInstalled = () => {
      installPrompt.current = null;
      setInstallAvailable(false);
    };
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  return {
    installAvailable,
    async install() {
      const prompt = installPrompt.current;
      if (!prompt) return;
      await prompt.prompt();
      await prompt.userChoice;
      installPrompt.current = null;
      setInstallAvailable(false);
    },
  };
}
