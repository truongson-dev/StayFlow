import { documentFontsReady } from '@/shared/landing-platform';
import { PlainButton } from '@/shared/landing-ui';
import { LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './document-reader.module.css';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ReactNode, RefObject } from 'react';
import type { DocMeta, DocSection, DocUi, DocumentContent } from '@/shared/landing-content';
import { DocumentBlock } from './document-blocks';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/* =========================================================================
   Long-form reader shared by the privacy policy, terms of use and user guide.
   Section ids are language-neutral, so switching language reuses the same DOM
   nodes and keeps reveal, observer and scroll state.
   ========================================================================= */

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Highlight the section being read and mirror it into the URL hash. */
function useActiveSection(ids: string[]): string {
  const [active, setActive] = useState(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    return ids.includes(hash) ? hash : (ids[0] ?? '');
  });
  const idsKey = ids.join('|');

  useEffect(() => {
    const order = idsKey.split('|');
    let io: IntersectionObserver;
    const observe = () => {
      io?.disconnect();
      const firstSection = document.getElementById(order[0] ?? '');
      if (!firstSection) return;
      // Match the responsive anchor offset, including the mobile contents bar.
      const offset = parseFloat(getComputedStyle(firstSection).scrollMarginTop);
      // IntersectionObserver percentages use root width, so use pixels for this vertical band.
      const bottom = Math.max(0, window.innerHeight - offset - 80);
      const visible = new Set<string>();
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) visible.add(entry.target.id);
            else visible.delete(entry.target.id);
          });
          const first = order.find((id) => visible.has(id));
          if (first) setActive(first);
        },
        { rootMargin: `-${offset}px 0px -${bottom}px 0px`, threshold: 0 },
      );
      order.forEach((id) => {
        const el = document.getElementById(id);
        if (el) io.observe(el);
      });
    };
    observe();
    window.addEventListener('resize', observe);
    return () => {
      io?.disconnect();
      window.removeEventListener('resize', observe);
    };
  }, [idsKey]);

  // Sync the hash without adding history entries or auto-scrolling.
  useEffect(() => {
    if (active && window.location.hash.slice(1) !== active) {
      window.history.replaceState(window.history.state, '', `#${active}`);
    }
  }, [active]);

  return active;
}

/** Reading progress bar — sets a CSS var only, animated via transform scaleX. */
function useReadingProgress(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, doc.scrollTop / max)) : 0;
      ref.current?.style.setProperty('--progress', String(p));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [ref]);
}

/** One-time soft reveal for `.policy-reveal`. Re-runs when `content` changes so
 * new nodes still appear; nodes that already have `in` keep it. */
export function useDocumentReveal(content: unknown) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.policy-reveal'));
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -10% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [content]);
}

/** Keep the linked section in view on load and when translated paragraphs reflow. */
function useScrollToHash(content: DocumentContent) {
  // Capture before effects/observers can replace the hash during a language change.
  const hashRef = useRef('');
  hashRef.current = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
  useEffect(() => {
    const id = hashRef.current;
    if (!id || !content.sections.some((section) => section.id === id)) return;
    let cancelled = false;
    // Web fonts can change paragraph heights; align only once that layout is ready.
    void documentFontsReady().then(() => {
      if (!cancelled) document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    return () => {
      cancelled = true;
    };
  }, [content]);
}

/** Smooth-scroll to a section, respecting reduced motion. */
function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  window.history.replaceState(window.history.state, '', `#${id}`);
}

function AnchorIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses('h-4 w-4')}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M9 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses(`h-4 w-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ReadingProgress() {
  const ref = useRef<HTMLDivElement>(null);
  useReadingProgress(ref);
  return (
    <div aria-hidden className={marketingClasses('fixed inset-x-0 top-16 z-40 h-[3px] bg-transparent md:top-[72px]')}>
      <div ref={ref} className={marketingClasses('doc-progress h-full w-full bg-brand')} />
    </div>
  );
}

function DocumentSection({ section, index, anchorLabel }: { section: DocSection; index: number; anchorLabel: string }) {
  return (
    <section
      id={section.id}
      className={marketingClasses('doc-section policy-reveal border-t border-line pt-10 first:border-t-0 first:pt-0')}
      style={{ ['--policy-reveal-delay' as string]: index === 0 ? '0ms' : '40ms' }}
    >
      <div className={marketingClasses('doc-heading group')}>
        <Text
          render="h2"
          display="block"
          className={marketingClasses(
            'flex items-center gap-2 text-xl font-bold leading-snug tracking-tight text-ink sm:text-2xl',
          )}
        >
          {section.number ? `${section.number}. ${section.title}` : section.title}
          <LinkButton
            noTextWrap
            href={`#${section.id}`}
            intent="link"
            onPress={(e) => {
              e.preventDefault();
              scrollToSection(section.id);
            }}
            className={marketingClasses('doc-anchor text-faint transition-colors hover:text-brand')}
            aria-label={`${anchorLabel} ${section.title}`}
          >
            <AnchorIcon />
          </LinkButton>
        </Text>
      </div>
      <div className={marketingClasses('doc-body')}>
        {section.blocks.map((block, i) => (
          <DocumentBlock key={i} block={block} />
        ))}
      </div>
    </section>
  );
}

export function DocumentHero({ meta, children }: { meta: DocMeta; children?: ReactNode }) {
  return (
    <section className={marketingClasses('border-b border-line bg-page-soft')}>
      <div className={marketingClasses('mx-auto w-[calc(100%-2rem)] max-w-[1200px] py-12 sm:py-16 md:py-20')}>
        <div className={marketingClasses('doc-hero-stack policy-reveal max-w-3xl')}>
          {meta.eyebrow && (
            <Text render="p" display="block" className={marketingClasses('doc-eyebrow')}>
              {meta.eyebrow}
            </Text>
          )}
          <Text
            render="h1"
            display="block"
            className={marketingClasses(
              'text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-4xl md:text-[2.75rem]',
            )}
          >
            {meta.title}
          </Text>
          {meta.description && (
            <Text
              render="p"
              display="block"
              className={marketingClasses('max-w-2xl text-base leading-relaxed text-sub sm:text-lg')}
            >
              {meta.description}
            </Text>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}

function tocLabel(section: DocSection) {
  return (
    <>
      {section.number && (
        <span className={marketingClasses('doc-toc-number shrink-0 tabular-nums')}>{section.number}.</span>
      )}
      <span>{section.title}</span>
    </>
  );
}

/** Mục lục dài hơn màn hình (điều khoản có 17 mục) thì tự cuộn bên trong, và
 * luôn kéo mục đang đọc vào vùng nhìn thấy. Chỉ cuộn khung mục lục, không dùng
 * `scrollIntoView` vì nó sẽ cuộn cả trang. */
function useKeepActiveInView(ref: RefObject<HTMLElement | null>, activeId: string) {
  useEffect(() => {
    const nav = ref.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !item) return;
    const navBox = nav.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    // Giữ mục đang đọc ở khoảng giữa khung để thấy được cả mục trước lẫn mục sau.
    const margin = nav.clientHeight * 0.25;
    if (itemBox.top >= navBox.top + margin && itemBox.bottom <= navBox.bottom - margin) return;
    nav.scrollTo({
      top: nav.scrollTop + itemBox.top - navBox.top - (nav.clientHeight - itemBox.height) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }, [ref, activeId]);
}

function DocumentToc({ sections, ui, activeId }: { sections: DocSection[]; ui: DocUi; activeId: string }) {
  const navRef = useRef<HTMLElement>(null);
  useKeepActiveInView(navRef, activeId);
  return (
    <nav ref={navRef} aria-label={ui.tocAria} className={marketingClasses('doc-toc sticky top-24')}>
      <Text
        render="p"
        display="block"
        className={marketingClasses('mb-3 text-xs font-bold uppercase tracking-wider text-faint')}
      >
        {ui.tocHeading}
      </Text>
      <ul className={marketingClasses('space-y-0.5')}>
        {sections.map((s) => {
          const active = s.id === activeId;
          return (
            <li key={s.id} className={marketingClasses(`doc-toc-item ${active ? 'is-active' : ''}`)}>
              <LinkButton
                noTextWrap
                href={`#${s.id}`}
                aria-current={active ? 'true' : undefined}
                intent="link"
                onPress={(e) => {
                  e.preventDefault();
                  scrollToSection(s.id);
                }}
                className={marketingClasses(
                  `doc-toc-link flex items-start gap-2.5 py-2 pl-3 pr-2 text-sm leading-snug transition-colors duration-200 ${
                    active ? 'font-semibold text-brand' : 'font-normal text-sub hover:text-ink'
                  }`,
                )}
              >
                {tocLabel(s)}
              </LinkButton>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function DocumentTocMobile({ sections, ui, activeId }: { sections: DocSection[]; ui: DocUi; activeId: string }) {
  const [open, setOpen] = useState(false);
  const activeSection = sections.find((s) => s.id === activeId) ?? sections[0];

  return (
    <div
      className={marketingClasses(
        'sticky top-16 z-30 -mx-4 border-b border-line bg-page/90 px-4 py-2.5 backdrop-blur md:top-[72px] lg:hidden',
      )}
    >
      <PlainButton
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={marketingClasses(
          'flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-2.5 text-left',
        )}
      >
        <span className={marketingClasses('min-w-0')}>
          <span className={marketingClasses('block text-[11px] font-semibold uppercase tracking-wider text-faint')}>
            {ui.tocMobileHeading}
          </span>
          <span className={marketingClasses('mt-0.5 block truncate text-sm font-semibold text-ink')}>
            {activeSection?.number ? `${activeSection.number}. ${activeSection.title}` : activeSection?.title}
          </span>
        </span>
        <span className={marketingClasses('text-sub')}>
          <ChevronIcon open={open} />
        </span>
      </PlainButton>

      <div
        className={marketingClasses(
          `doc-toc-panel grid overflow-hidden ${
            open ? 'grid-rows-[1fr] transition-[grid-template-rows] duration-200 ease-out' : 'grid-rows-[0fr]'
          }`,
        )}
      >
        <ul className={marketingClasses('min-h-0 overflow-hidden pt-1.5')}>
          {sections.map((s) => {
            const active = s.id === activeId;
            return (
              <li key={s.id}>
                <LinkButton
                  noTextWrap
                  href={`#${s.id}`}
                  aria-current={active ? 'true' : undefined}
                  intent="link"
                  onPress={(e) => {
                    e.preventDefault();
                    // Collapse before measuring the anchor; otherwise its moving height
                    // leaves the smooth scroll aimed above the selected heading.
                    flushSync(() => setOpen(false));
                    scrollToSection(s.id);
                  }}
                  className={marketingClasses(
                    `doc-toc-link flex items-start gap-2.5 rounded-lg px-3 py-2 text-sm leading-snug transition-colors ${
                      active ? 'bg-brand-soft font-semibold text-brand' : 'text-sub hover:bg-page-soft'
                    }`,
                  )}
                >
                  {tocLabel(s)}
                </LinkButton>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Closing card below the article, e.g. a link to the next guide. */
export function DocumentFooterCard({
  title,
  desc,
  href,
  cta,
  email,
}: {
  title: string;
  desc?: string;
  href: string;
  cta: string;
  email?: string;
}) {
  return (
    <div className={marketingClasses('doc-contact-card policy-reveal mt-12')}>
      <div>
        <Text
          render="h2"
          display="block"
          className={marketingClasses('text-lg font-bold tracking-tight text-ink sm:text-xl')}
        >
          {title}
        </Text>
        {desc && (
          <Text
            render="p"
            display="block"
            className={marketingClasses('mt-1.5 max-w-xl text-[15px] leading-7 text-sub')}
          >
            {desc}
          </Text>
        )}
        {email && (
          <LinkButton
            noTextWrap
            href={`mailto:${email}`}
            intent="link"
            className={marketingClasses('doc-contact-card__email')}
          >
            {email}
          </LinkButton>
        )}
      </div>
      <LinkButton
        noTextWrap
        href={href}
        className={marketingClasses('btn-primary w-full shrink-0 px-5 py-2.5 text-sm sm:w-auto')}
        intent="primary"
      >
        {cta}
      </LinkButton>
    </div>
  );
}

/**
 * `nav` renders between the hero and the article (e.g. a guide topic switcher);
 * `footer` renders after the last section.
 */
export default function DocumentReader({
  content,
  nav,
  footer,
}: {
  content: DocumentContent;
  nav?: ReactNode;
  footer?: ReactNode;
}) {
  const { meta, ui, sections, contactCard } = content;
  const ids = sections.map((s) => s.id);

  const activeId = useActiveSection(ids);
  useDocumentReveal(content);
  useScrollToHash(content);

  return (
    <div>
      <ReadingProgress />
      <main className={marketingClasses('bg-page pt-16 md:pt-[72px]')}>
        <DocumentHero meta={meta} />
        {nav}
        <DocumentTocMobile sections={sections} ui={ui} activeId={activeId} />

        <div
          className={marketingClasses(
            'mx-auto grid w-[calc(100%-2rem)] max-w-[1200px] gap-x-16 py-12 md:py-16 lg:grid-cols-[240px_minmax(0,1fr)]',
          )}
        >
          <aside className={marketingClasses('hidden lg:block')}>
            <DocumentToc sections={sections} ui={ui} activeId={activeId} />
          </aside>

          <article className={marketingClasses('min-w-0 lg:max-w-[760px]')}>
            <div className={marketingClasses('space-y-10')}>
              {sections.map((section, index) => (
                <DocumentSection key={section.id} section={section} index={index} anchorLabel={ui.anchorLabel} />
              ))}
            </div>
            {contactCard && (
              <DocumentFooterCard
                title={contactCard.title}
                desc={contactCard.desc}
                href={`mailto:${contactCard.email}`}
                cta={contactCard.cta}
                email={contactCard.email}
              />
            )}
            {footer}
          </article>
        </div>
      </main>
    </div>
  );
}
