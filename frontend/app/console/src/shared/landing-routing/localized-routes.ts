import type { Lang } from '../landing-i18n';

/* Public document routes carry their language in the path: switching language
   moves to the sibling path, and opening a path selects its language. */

export type DocumentPage = 'privacy' | 'terms' | 'guide';
export type GuideTopic = 'console' | 'extension' | 'mobile' | 'guest' | 'support';

const PAGE_PATHS: Record<DocumentPage, Record<Lang, string>> = {
  privacy: { vi: '/chinh-sach-bao-mat', en: '/privacy-policy', ko: '/ko/privacy-policy' },
  terms: { vi: '/dieu-khoan-su-dung', en: '/terms-of-use', ko: '/ko/terms-of-use' },
  guide: { vi: '/huong-dan-su-dung', en: '/user-guide', ko: '/ko/user-guide' },
};

const GUIDE_TOPIC_SLUGS: Record<GuideTopic, Record<Lang, string>> = {
  console: { vi: 'trang-quan-tri', en: 'admin-site', ko: 'admin-site' },
  extension: { vi: 'tien-ich-le-tan', en: 'front-desk', ko: 'front-desk' },
  mobile: { vi: 'ung-dung-nhan-vien', en: 'staff-app', ko: 'staff-app' },
  guest: { vi: 'khach-luu-tru', en: 'guest', ko: 'guest' },
  support: { vi: 'xu-ly-su-co', en: 'troubleshooting', ko: 'troubleshooting' },
};

export const GUIDE_TOPICS = Object.keys(GUIDE_TOPIC_SLUGS) as GuideTopic[];

export type LocalizedRoute = { page: DocumentPage; lang: Lang; topic?: GuideTopic };

export function localizedPath(page: DocumentPage, lang: Lang, topic?: GuideTopic): string {
  const base = PAGE_PATHS[page][lang];
  return page === 'guide' && topic ? `${base}/${GUIDE_TOPIC_SLUGS[topic][lang]}` : base;
}

/** Every concrete path, for route registration. */
export const LOCALIZED_ROUTES: (LocalizedRoute & { path: string })[] = (
  Object.keys(PAGE_PATHS) as DocumentPage[]
).flatMap((page) =>
  (Object.keys(PAGE_PATHS[page]) as Lang[]).flatMap((lang) => [
    { page, lang, path: localizedPath(page, lang) },
    ...(page === 'guide'
      ? GUIDE_TOPICS.map((topic) => ({ page, lang, topic, path: localizedPath(page, lang, topic) }))
      : []),
  ]),
);

export function matchLocalizedPath(pathname: string): LocalizedRoute | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const route = LOCALIZED_ROUTES.find((r) => r.path === normalized);
  return route ? { page: route.page, lang: route.lang, topic: route.topic } : null;
}
