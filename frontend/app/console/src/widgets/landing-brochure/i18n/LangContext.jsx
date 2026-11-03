import { createContext, useContext, useCallback, useEffect, useState } from 'react';

/* Ngon ngu brochure: Viet / Anh / Han. Mac dinh theo <html lang>, luu localStorage. */
export const LANGS = [
  { code: 'vi', label: 'VI', name: 'Tiếng Việt' },
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'ko', label: 'KO', name: '한국어' },
];

const KEY = 'diid-lang';
const CODES = LANGS.map((l) => l.code);

function readInitial() {
  /* ?lang= tren URL uu tien cao nhat: trinh sinh PDF (scripts/make-pdf.mjs)
     va deep-link chia se dung duong nay de chon ngon ngu. */
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q && CODES.includes(q)) return q;
  } catch {
    /* URL la (khong the xay ra tren trinh duyet) */
  }
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && CODES.includes(saved)) return saved;
  } catch {
    /* che do rieng tu chan localStorage */
  }
  return 'vi';
}

const LangContext = createContext({ lang: 'vi', setLang: () => {} });

export function LangProvider({ children }) {
  const [lang, setLang] = useState(readInitial);

  useEffect(() => {
    document.documentElement.setAttribute('lang', lang);
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* bo qua */
    }
  }, [lang]);

  const set = useCallback((code) => {
    if (CODES.includes(code)) setLang(code);
  }, []);

  return <LangContext.Provider value={{ lang, setLang: set }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

/** Chon ban dich theo ngon ngu hien tai; fallback ve tieng Viet roi tieng Anh. */
export function pick(dict, lang) {
  if (!dict) return '';
  return dict[lang] ?? dict.vi ?? dict.en ?? '';
}
