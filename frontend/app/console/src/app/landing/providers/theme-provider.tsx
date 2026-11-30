import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { UIProvider } from '@di/ui';
import { createMarketingUIConfig, marketingThemeVariables } from '@di/ui/marketing.web';
import { ThemeContext, type Theme } from '@/shared/landing-preferences';
import { websiteThemeVariables } from './theme-variables';

const marketingConfig = createMarketingUIConfig();

function readInitial(): Theme {
  try {
    const saved = localStorage.getItem('dio-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* Storage is optional. */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function apply(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readInitial);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem('dio-theme', t);
    } catch {
      /* ignore */
    }
    apply(t);
  }, []);

  const toggle = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('dio-theme', next);
      } catch {
        /* ignore */
      }
      apply(next);
      return next;
    });
  }, []);

  useEffect(() => apply(theme), [theme]);

  // Keep in sync with OS changes only while the user hasn't chosen explicitly.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem('dio-theme');
      } catch {
        /* ignore */
      }
      if (saved !== 'light' && saved !== 'dark') setTheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, toggle, setTheme }}>
      <UIProvider toastPlacement="top-right" theme={theme} config={marketingConfig}>
        <div style={{ ...marketingThemeVariables[theme], ...websiteThemeVariables[theme] }}>{children}</div>
      </UIProvider>
    </ThemeContext.Provider>
  );
}
