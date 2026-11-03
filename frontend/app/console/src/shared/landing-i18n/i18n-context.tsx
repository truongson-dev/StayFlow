import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Content, Lang } from './types';
import { vi } from './vi';
import { en } from './en';
import { ko } from './ko';

const dict: Record<Lang, Content> = { vi, en, ko };
const LANGS: Lang[] = ['vi', 'en', 'ko'];

interface I18nValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  langs: Lang[];
  t: Content;
}

const I18nContext = createContext<I18nValue | null>(null);

function detectInitial(): Lang {
  try {
    const saved = localStorage.getItem('dio-lang') as Lang | null;
    if (saved && LANGS.includes(saved)) return saved;
  } catch {
    /* ignore */
  }
  return 'vi';
}

/** `initialLang` comes from a language-bearing URL and wins over the saved preference. */
export function I18nProvider({ children, initialLang }: { children: ReactNode; initialLang?: Lang }) {
  const [lang, setLangState] = useState<Lang>(() => initialLang ?? detectInitial());

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem('dio-lang', l);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const value = useMemo<I18nValue>(() => ({ lang, setLang, langs: LANGS, t: dict[lang] }), [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
