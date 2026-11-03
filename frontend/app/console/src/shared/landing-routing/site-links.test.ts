import { describe, expect, it } from 'vitest';
import { isExternalLink, siteLinkHref } from './site-links';

describe('site links', () => {
  it('keeps section anchors on the homepage and points back to it elsewhere', () => {
    expect(siteLinkHref({ href: '#bang-gia' }, 'vi', true, '/landing-page/')).toBe('#bang-gia');
    expect(siteLinkHref({ href: '#bang-gia' }, 'vi', false, '/landing-page/')).toBe('/landing-page/#bang-gia');
  });

  it('opens documents in the current language under the website base', () => {
    expect(siteLinkHref({ page: 'guide', topic: 'mobile' }, 'en', true, '/landing-page/')).toBe(
      '/landing-page/user-guide/staff-app',
    );
    expect(siteLinkHref({ page: 'privacy' }, 'vi', false, '/')).toBe('/chinh-sach-bao-mat');
  });

  it('passes external URLs through unchanged', () => {
    const link = { href: 'https://www.youtube.com/@diidvn' };
    expect(siteLinkHref(link, 'ko', false, '/')).toBe(link.href);
    expect(isExternalLink(link)).toBe(true);
    expect(isExternalLink({ href: '#faq' })).toBe(false);
  });
});
