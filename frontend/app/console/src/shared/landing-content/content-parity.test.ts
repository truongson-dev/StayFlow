import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Lang } from '../landing-i18n';
import type { DocBlock, DocumentContent } from './document';
import { getPrivacyContent, getTermsContent } from './legal';
import { getUserGuide, getProductTourShots } from './user-guide';
import { vi as vietnamese } from '../landing-i18n/vi';
import { en as english } from '../landing-i18n/en';
import { ko as korean } from '../landing-i18n/ko';
import { DASHBOARD_SLIDES } from './dashboard-gallery';
import { AUDIENCE_MEDIA } from './audience';
import { GUIDE_FIGURES } from './user-guide/figures';
import { GUIDE_VIDEOS } from './user-guide/videos';
import { GUIDE_TOPICS } from '../landing-routing';

const LANGS: Lang[] = ['vi', 'en', 'ko'];
const publicDir = fileURLToPath(new URL('../../../public/landing-page', import.meta.url));

// Section ids and block kinds must match across languages so a language switch keeps the hash and scroll.
const kinds = (blocks: DocBlock[]) => blocks.map((b) => (b.kind === 'p' && b.lead ? 'p+lead' : b.kind)).join(',');
const shape = (doc: Pick<DocumentContent, 'sections'>) => doc.sections.map((s) => [s.id, s.number, kinds(s.blocks)]);

describe('public document content', () => {
  it('gives every audience role its own shipped photo, translated features and guide', () => {
    for (const content of [vietnamese, english, korean]) {
      const roles = content.audience.tabs;
      expect(new Set(roles.map((role) => AUDIENCE_MEDIA[role.key].src)).size).toBe(roles.length);
      for (const role of roles) {
        const media = AUDIENCE_MEDIA[role.key];
        expect(existsSync(publicDir + media.src), media.src).toBe(true);
        expect(role.pointTitles).toHaveLength(role.points.length);
        expect(media.points).toHaveLength(role.points.length);
        expect(GUIDE_TOPICS).toContain(media.topic);
        expect(role.headline.trim()).not.toBe('');
        expect(role.photoAlt.trim()).not.toBe('');
      }
    }
  });

  it('ships labeled dashboard images for every operational topic in each language', () => {
    for (const content of [vietnamese, english, korean]) {
      const d = content.dashboard;
      expect(d.pointTitles).toHaveLength(d.points.length);
      expect(d.galleryLabels).toHaveLength(DASHBOARD_SLIDES.length);
      expect(d.imageLabels).toHaveLength(DASHBOARD_SLIDES.length);
      expect(new Set(DASHBOARD_SLIDES.map((slide) => slide.feature)).size).toBe(d.points.length);
      DASHBOARD_SLIDES.forEach((slide, index) => {
        expect(d.imageLabels[index]).toHaveLength(slide.images.length);
        for (const src of slide.images) expect(existsSync(publicDir + src), src).toBe(true);
      });
    }
  });

  it('gives each timed feature a distinct shipped image and localized caption', () => {
    for (const [lang, content] of [
      ['vi', vietnamese],
      ['en', english],
      ['ko', korean],
    ] as const) {
      content.nav.solutions.items.forEach((item, index) => {
        if (!('page' in item) || !item.topic) return;
        const role = content.productTour.roles[index]!;
        const images = getProductTourShots(item.topic, lang);
        expect(images, `${lang}:${item.topic}`).toHaveLength(role.features.length);
        expect(new Set(images.map((image) => image.src)).size).toBe(role.features.length);
        expect(role.shots).toHaveLength(role.features.length);
        for (const image of images) {
          expect(existsSync(publicDir + image.src), image.src).toBe(true);
          expect(image.alt.trim()).not.toBe('');
        }
      });
    }
  });

  it('keeps the same sections and blocks in every language', () => {
    for (const lang of LANGS) {
      expect(shape(getPrivacyContent(lang))).toEqual(shape(getPrivacyContent('vi')));
      expect(shape(getTermsContent(lang))).toEqual(shape(getTermsContent('vi')));
      const guide = getUserGuide(lang);
      for (const [topic, article] of Object.entries(guide.topics)) {
        expect(shape(article)).toEqual(shape(getUserGuide('vi').topics[topic as keyof typeof guide.topics]));
      }
    }
  });

  it('uses unique section ids within each article', () => {
    const articles = [getPrivacyContent('vi'), getTermsContent('vi'), ...Object.values(getUserGuide('vi').topics)];
    for (const article of articles) {
      const ids = article.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('only references images that ship in public/', () => {
    for (const lang of LANGS) {
      const guide = getUserGuide(lang);
      const images = [
        ...Object.values(guide.topics).flatMap((t) => (t.image ? [t.image] : [])),
        ...Object.values(guide.topics).flatMap((t) =>
          t.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'figure' ? b.images : []))),
        ),
      ];
      for (const image of images) {
        expect(existsSync(publicDir + image.src), image.src).toBe(true);
        expect(image.alt.trim()).not.toBe('');
      }
    }
  });

  it('places every guide figure inside an existing section', () => {
    for (const topic of GUIDE_TOPICS) {
      const sections = getUserGuide('vi').topics[topic].sections;
      for (const placement of GUIDE_FIGURES[topic]) {
        const section = sections.find((s) => s.id === placement.section);
        expect(section, `${topic}#${placement.section}`).toBeDefined();
        // Positions refer to the text blocks, i.e. before any figure or video is merged in.
        const textBlocks = section!.blocks.filter((b) => b.kind !== 'figure' && b.kind !== 'video').length;
        expect(placement.after ?? 0, `${topic}#${placement.section}`).toBeLessThan(textBlocks);
      }
    }
  });

  it('places every guide video inside an existing section and uses real video ids', () => {
    for (const topic of GUIDE_TOPICS) {
      const sections = getUserGuide('vi').topics[topic].sections;
      for (const placement of GUIDE_VIDEOS[topic]) {
        const section = sections.find((s) => s.id === placement.section);
        expect(section, `${topic}#${placement.section}`).toBeDefined();
        const textBlocks = section!.blocks.filter((b) => b.kind !== 'figure' && b.kind !== 'video').length;
        expect(placement.after, `${topic}#${placement.section}`).toBeLessThan(textBlocks);
        expect(placement.video.id).toMatch(/^[\w-]{11}$/);
      }
    }
  });

  it('flags the Vietnamese-only videos in the other languages', () => {
    const videoNotes = (lang: Lang) =>
      Object.values(getUserGuide(lang).topics).flatMap((t) =>
        t.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'video' ? [b.note] : []))),
      );
    expect(videoNotes('vi').length).toBeGreaterThan(0);
    expect(videoNotes('vi').every((note) => note === undefined)).toBe(true);
    for (const lang of ['en', 'ko'] as const) {
      expect(videoNotes(lang)).toHaveLength(videoNotes('vi').length);
      expect(videoNotes(lang).every((note) => !!note)).toBe(true);
    }
  });
});
