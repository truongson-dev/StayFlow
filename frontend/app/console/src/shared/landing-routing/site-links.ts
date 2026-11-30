import type { Lang } from '../landing-i18n';
import { websitePath } from '../landing-platform';
import { localizedPath, type DocumentPage, type GuideTopic } from './localized-routes';

/** Where a menu or footer link goes: a landing section (`#id`), an external URL, or a document in the current language. */
export type LinkTarget = { href: string } | { page: DocumentPage; topic?: GuideTopic };

/** Section anchors only exist on the homepage, so other pages link back to it; external URLs pass through. */
export function siteLinkHref(link: LinkTarget, lang: Lang, isHome: boolean, base?: string): string {
  if ('page' in link) return websitePath(localizedPath(link.page, lang, link.topic), base);
  if (/^https?:/.test(link.href)) return link.href;
  return isHome ? link.href : websitePath(`/${link.href}`, base);
}

export function isExternalLink(link: LinkTarget): boolean {
  return 'href' in link && /^https?:/.test(link.href);
}
