/* global document, localStorage */
import { useCallback, useEffect, useState } from 'react';

const KEY = 'diid-theme';

function readInitial() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') || 'light';
}

/**
 * Sang/toi theo token trong theme.css.
 * Gia tri ban dau da duoc script inline trong index.html dat truoc paint,
 * hook nay chi dong bo lai voi React va luu lua chon.
 */
export function useTheme() {
  const [theme, setTheme] = useState(readInitial);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* che do rieng tu chan localStorage — bo qua */
    }
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, toggle };
}
