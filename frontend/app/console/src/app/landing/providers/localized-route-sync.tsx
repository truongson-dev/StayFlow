import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useI18n, type Lang } from '@/shared/landing-i18n';
import { localizedPath, matchLocalizedPath } from '@/shared/landing-routing';

/** Keeps the language and a language-bearing URL in step: opening a path selects its
 * language, and switching language moves to the sibling path, keeping the section hash. */
export function LocalizedRouteSync() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { lang, setLang } = useI18n();
  const previous = useRef<{ pathname: string; lang: Lang } | null>(null);

  useEffect(() => {
    const last = previous.current;
    previous.current = { pathname, lang };
    const route = matchLocalizedPath(pathname);
    if (!route || route.lang === lang) return;
    if (!last || last.pathname !== pathname) setLang(route.lang);
    else if (last.lang !== lang)
      navigate(localizedPath(route.page, lang, route.topic) + window.location.hash, { replace: true });
  }, [pathname, lang, setLang, navigate]);

  return null;
}
