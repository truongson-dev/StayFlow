import type { Lang } from '../../landing-i18n';
import type { UserGuideContent } from './types';
import { userGuideVi } from './vi';
import { userGuideEn } from './en';
import { userGuideKo } from './ko';
import { GUIDE_CARD_IMAGES, GUIDE_FIGURES, PRODUCT_TOUR_SHOTS, PRODUCT_TOUR_RELATED, localizeShot } from './figures';
import { GUIDE_VIDEOS, localizeVideo } from './videos';
import type { GuideTopic } from '../../landing-routing';
import type { DocBlock, DocImage } from '../document';

const texts: Record<Lang, UserGuideContent> = { vi: userGuideVi, en: userGuideEn, ko: userGuideKo };

function withFigures(lang: Lang): UserGuideContent {
  const guide = texts[lang];
  const topics = Object.fromEntries(
    Object.entries(guide.topics).map(([key, article]) => {
      const topic = key as GuideTopic;
      const card = GUIDE_CARD_IMAGES[topic];
      const sections = article.sections.map((section) => {
        const insertions: { after: number; block: DocBlock }[] = [
          ...GUIDE_FIGURES[topic]
            .filter((f) => f.section === section.id)
            .map((f) => ({
              after: f.after ?? section.blocks.length - 1,
              block: { kind: 'figure' as const, images: f.images.map((s) => localizeShot(s, lang)) },
            })),
          ...GUIDE_VIDEOS[topic]
            .filter((v) => v.section === section.id)
            .map((v) => ({ after: v.after, block: localizeVideo(v.video, lang) })),
        ];
        if (!insertions.length) return section;
        const blocks: DocBlock[] = [...section.blocks];
        // Insert from the last position so earlier indexes stay valid; reversing first keeps declared order on ties.
        for (const { after, block } of insertions.reverse().sort((a, b) => b.after - a.after)) {
          blocks.splice(after + 1, 0, block);
        }
        return { ...section, blocks };
      });
      return [topic, { ...article, image: card && localizeShot(card, lang), sections }];
    }),
  ) as UserGuideContent['topics'];
  return { ...guide, topics };
}

const guides: Record<Lang, UserGuideContent> = { vi: withFigures('vi'), en: withFigures('en'), ko: withFigures('ko') };

export const getUserGuide = (lang: Lang): UserGuideContent => guides[lang];

/** Screenshots for the landing product tour, with alt text in the given language. */
export const getProductTourShots = (topic: GuideTopic, lang: Lang): DocImage[] =>
  (PRODUCT_TOUR_SHOTS[topic] ?? []).map((s) => localizeShot(s, lang));
export type { GuideHub, GuideTopicContent, GuideUi, UserGuideContent } from './types';

export const getProductTourRelated = (topic: GuideTopic, lang: Lang): DocImage[] =>
  (PRODUCT_TOUR_RELATED[topic] ?? []).map((s) => localizeShot(s, lang));
