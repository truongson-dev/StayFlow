import { useEffect } from 'react';
import { useI18n } from '@/shared/landing-i18n';

/** `index.html` ships Vietnamese metadata for the first paint; the tab title and description follow the language. */
export function DocumentTitleSync({ brochure }: { brochure: boolean }) {
  const { t } = useI18n();
  const title = brochure ? t.common.brochureTitle : t.common.siteTitle;
  useEffect(() => {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.common.siteDescription);
  }, [title, t]);
  return null;
}
