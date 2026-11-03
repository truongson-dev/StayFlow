/* Language-neutral structure for long-form public documents (policies, terms,
   user guide). Section ids stay identical across languages so the URL hash,
   reveal state and scroll position survive a language switch. */

/** `screen` spans the column, `phone` is a narrow portrait capture, `inset` a small crop, `bare` a transparent device mockup. */
export type DocImage = { src: string; alt: string; frame?: 'phone' | 'screen' | 'inset' | 'bare' };

export type DocBlock =
  /** `lead` renders in bold before the text, e.g. a defined term in a legal definition. */
  | { kind: 'p'; text: string; lead?: string }
  | { kind: 'subheading'; text: string }
  | { kind: 'callout'; tone?: 'note' | 'tip' | 'warning'; title?: string; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'steps'; items: string[] }
  | { kind: 'dl'; items: { term: string; desc: string }[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'figure'; images: DocImage[]; caption?: string }
  /** YouTube demo; `note` flags the spoken language when it differs from the page language. */
  | { kind: 'video'; videoId: string; thumbnail: string; title: string; playLabel: string; note?: string }
  | { kind: 'contact'; items: { label: string; value: string; href?: string }[] };

export type DocSection = { id: string; number?: string; title: string; blocks: DocBlock[] };

export type DocMeta = {
  eyebrow?: string;
  title: string;
  description?: string;
};

export type DocUi = {
  tocHeading: string;
  tocMobileHeading: string;
  tocAria: string;
  anchorLabel: string;
};

/** Closing card with a mail link, used by the legal documents. */
export type DocContactCard = { title: string; desc: string; cta: string; email: string };

export type DocumentContent = { meta: DocMeta; ui: DocUi; sections: DocSection[]; contactCard?: DocContactCard };
