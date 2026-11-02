import { websitePath } from '@/shared/landing-platform';
import { LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './hero.module.css';
import { type CSSProperties, useEffect, useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { Icon } from '@di/ui/marketing.web';
import { SOCIAL_LINKS } from '@/shared/landing-content';
import { SocialIcon, type ToneIcon } from '@/shared/landing-ui';
import HeroProductShowcase from './hero-product-showcase';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Same order as `hero.highlights`: take request, assign, done with proof, owner overview. */
const HIGHLIGHT_ICONS: ToneIcon[] = [
  { name: 'qr', tone: 'blue' },
  { name: 'users', tone: 'amber' },
  { name: 'check', tone: 'green' },
  { name: 'chart', tone: 'violet' },
];

const ROTATE_MS = 2600;

export default function Hero() {
  const { t } = useI18n();
  const h = t.hero;

  // Header cao 64px (md: 72px) và `fixed`, nên `pt` chỉ cần vượt qua đúng chừng
  // đó cộng một khoảng thở ngắn — bản cũ để pt-32 (128px) làm phần trên hero
  // trống một mảng lớn trước khi tới headline.
  return (
    <section
      id="top"
      className={marketingClasses('hero-section relative overflow-hidden pt-16 pb-12 sm:pt-20 md:pt-22 md:pb-14')}
    >
      <div className={marketingClasses('container-page hero-grid')}>
        <div className={marketingClasses('text-center lg:text-left')}>
          <Text
            render="h1"
            display="block"
            className={marketingClasses('hero-title text-balance tracking-tight')}
            style={{ color: 'var(--marketing-heading)' }}
            // The rotating words are hidden from screen readers, so the heading names all of them at once.
            aria-label={`${h.headline} ${h.headlineRotating.before}${h.headlineRotating.words.join(', ')}`}
          >
            <span
              className={marketingClasses('hero-reveal block')}
              style={{ '--hero-delay': '260ms' } as CSSProperties}
            >
              {h.headline}
            </span>
            <span
              className={marketingClasses('hero-reveal block')}
              style={{ '--hero-delay': '400ms' } as CSSProperties}
            >
              <RotatingWords before={h.headlineRotating.before} words={h.headlineRotating.words} />
            </span>
          </Text>

          <Text
            render="p"
            display="block"
            className={marketingClasses(
              'hero-reveal mx-auto mt-6 max-w-xl whitespace-pre-line text-pretty text-[15px] leading-relaxed text-sub sm:text-lg lg:mx-0',
            )}
            style={{ '--hero-delay': '540ms' } as CSSProperties}
          >
            {h.sub}
          </Text>

          <div
            className={marketingClasses(
              'hero-reveal mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start',
            )}
            style={{ '--hero-delay': '660ms' } as CSSProperties}
          >
            <LinkButton
              noTextWrap
              href={websitePath('/dung-thu')}
              className={marketingClasses('btn-primary hero-cta shadow-strong')}
              intent="primary"
            >
              <span className={marketingClasses('hero-cta-icon')} aria-hidden>
                <svg
                  viewBox="0 0 24 24"
                  className={marketingClasses('h-4 w-4')}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {h.ctaPrimary}
            </LinkButton>
            <LinkButton
              noTextWrap
              href="#tinh-nang"
              intent="link"
              className={marketingClasses(
                'inline-flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-brand hover:text-brand-hover',
              )}
            >
              {h.linkExplore}
              <span aria-hidden>↓</span>
            </LinkButton>
            <div role="group" aria-label={h.follow} className={marketingClasses('hero-social')}>
              {SOCIAL_LINKS.map((social) => (
                <a
                  key={social.id}
                  href={social.href}
                  target="_blank"
                  rel="noopener"
                  aria-label={social.label}
                  title={social.label}
                  data-social={social.id}
                  className={marketingClasses('social-link')}
                >
                  <SocialIcon id={social.id} className={marketingClasses('social-link-icon')} />
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className={marketingClasses('hero-visual relative mx-auto w-full max-w-xl lg:max-w-none')}>
          <HeroProductShowcase />
        </div>
      </div>

      <div className={marketingClasses('container-page mt-10 md:mt-14')}>
        <Text render="h2" display="block" className={marketingClasses('hero-benefits-title')}>
          {h.highlightsTitle}
        </Text>
        <ul className={marketingClasses('reveal hero-steps')}>
          {h.highlights.map((item, i) => (
            <li key={item.title} className={marketingClasses('hero-step')}>
              <div className={marketingClasses('hero-step-card')}>
                <span className={marketingClasses('hero-step-icon')} data-tone={HIGHLIGHT_ICONS[i]?.tone}>
                  <Icon name={HIGHLIGHT_ICONS[i]?.name} className={marketingClasses('hero-step-glyph')} />
                </span>
                <Text render="h3" display="block" className={marketingClasses('hero-step-title')}>
                  {item.title}
                </Text>
                <Text render="p" display="block" className={marketingClasses('hero-step-desc')}>
                  {item.desc}
                </Text>
              </div>
            </li>
          ))}
        </ul>
        {/* Two identical lists scroll as one endless strip; the copy is decorative. */}
        <div className={marketingClasses('reveal hero-marquee')}>
          {[false, true].map((copy) => (
            <ul key={String(copy)} aria-hidden={copy || undefined} className={marketingClasses('hero-badges')}>
              {h.badges.map((badge) => (
                <li key={badge} className={marketingClasses('hero-badge')}>
                  <Icon name="check" className={marketingClasses('hero-badge-icon')} />
                  {badge}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Lines stacked in one grid cell, each "for" plus one word, so the line keeps the height of one line and stays
    centered on phones whichever word is showing. */
function RotatingWords({ before, words }: { before: string; words: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => setIndex((n) => (n + 1) % words.length), ROTATE_MS);
    return () => window.clearInterval(id);
  }, [words.length]);

  return (
    <span aria-hidden className={marketingClasses('hero-rotator')}>
      {words.map((word, i) => (
        <span key={word} className={marketingClasses(`hero-rotator-word${i === index ? ' is-active' : ''}`)}>
          {before}
          <span className={marketingClasses('hero-rotator-highlight')}>{word}</span>
        </span>
      ))}
    </span>
  );
}
