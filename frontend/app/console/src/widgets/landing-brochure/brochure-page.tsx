import { useEffect, useState } from 'react';
import { websitePath } from '@/shared/landing-platform';
// The approved product brochure is authored as JSX so it can still run as a standalone Vite app.
// @ts-expect-error The JSX module is verified by the brochure integrity check and the Console build.
import App from './App.jsx';
// @ts-expect-error The JSX module is verified by the brochure integrity check and the Console build.
import { LangProvider } from './i18n/LangContext.jsx';

const STYLE_PATHS = ['theme.css', 'flipbook.css', 'diid-pages.css', 'print-pdf.css'];
const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Noto+Sans+KR:wght@400;500;600;700;800&family=Outfit:wght@300;400;500;600;700&family=Poppins:wght@300;400;500;600;700&family=Mulish:wght@400;600;700&display=swap';

/**
 * StayFlow product brochure mounted at the landing's existing `/brochure` route.
 * Its original CSS controls the whole viewport, so these stylesheets exist only while the route is mounted.
 */
export default function BrochurePage() {
  const [stylesReady, setStylesReady] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.getAttribute('data-theme');
    const previousLang = root.getAttribute('lang');
    const wasDark = root.classList.contains('dark');
    const links = [...STYLE_PATHS.map((name) => websitePath(`/brochure/styles/${name}`)), FONTS_HREF].map(
      (href, index) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.dataset.productBrochureStyle = String(index);
        return link;
      },
    );

    let active = true;
    Promise.all(
      links.map(
        (link) =>
          new Promise<void>((resolve) => {
            link.addEventListener('load', () => resolve(), { once: true });
            link.addEventListener('error', () => resolve(), { once: true });
            document.head.appendChild(link);
            if (link.sheet) resolve();
          }),
      ),
    ).then(() => {
      if (active) setStylesReady(true);
    });

    return () => {
      active = false;
      links.forEach((link) => link.remove());
      if (previousTheme === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', previousTheme);
      if (previousLang === null) root.removeAttribute('lang');
      else root.setAttribute('lang', previousLang);
      root.classList.toggle('dark', wasDark);
    };
  }, []);

  if (!stylesReady) return <main aria-label="Đang tải hồ sơ sản phẩm" />;

  return (
    <LangProvider>
      <App />
    </LangProvider>
  );
}
