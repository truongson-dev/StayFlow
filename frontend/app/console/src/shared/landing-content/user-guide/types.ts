import type { GuideTopic } from '../../landing-routing';
import type { DocBlock, DocImage, DocMeta, DocSection, DocUi } from '../document';

/* The user guide is one source document split per product, like a help center:
   a hub that routes each role to its product, then one article per product. */

export type GuideTopicContent = {
  /** Short name used in the topic switcher and on hub cards. */
  label: string;
  audience: string;
  summary: string;
  /** Product screenshot on the hub card; added from the language-neutral figure set. */
  image?: DocImage;
  meta: DocMeta;
  sections: DocSection[];
};

export type GuideHub = {
  meta: DocMeta;
  intro: string;
  rolesTitle: string;
  roles: { head: string[]; rows: string[][] };
  note: DocBlock;
  topicsTitle: string;
  /** Plain-language meaning of the product and technical words used across the guide. */
  glossaryTitle: string;
  glossary: { term: string; desc: string }[];
};

export type GuideUi = DocUi & {
  topicNavAria: string;
  hubLabel: string;
  audienceLabel: string;
  openTopic: string;
  nextTopic: string;
};

export type UserGuideContent = {
  hub: GuideHub;
  ui: GuideUi;
  topics: Record<GuideTopic, GuideTopicContent>;
};
