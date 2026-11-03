import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Text } from '@di/ui';
import { Icon, LinkButton, SectionHeading } from '@di/ui/marketing.web';
import { AUDIENCE_MEDIA } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { localizedPath } from '@/shared/landing-routing';
import { layoutClasses } from '@/shared/landing-styles';
import { PlainButton } from '@/shared/landing-ui';
import styles from './role-showcase.module.css';

const POINT_TONES = ['blue', 'amber', 'green'];

/** Shared grid cells reserve the tallest panel: changing role never moves the next section. */
export default function Audience() {
  const { t, lang } = useI18n();
  const [active, setActive] = useState(0);
  const [loadPhotos, setLoadPhotos] = useState(false);
  const section = useRef<HTMLElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setLoadPhotos(true);
          observer.disconnect();
        }
      },
      { rootMargin: '500px' },
    );
    if (section.current) observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % t.audience.tabs.length;
        break;
      case 'ArrowLeft':
        next = (index - 1 + t.audience.tabs.length) % t.audience.tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = t.audience.tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus({ preventScroll: true });
    tabs.current[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }

  return (
    <section ref={section} id="vai-tro" className={layoutClasses(styles, 'section-y')}>
      <div className={layoutClasses(styles, 'container-page')}>
        <SectionHeading title={t.audience.title} desc={t.audience.desc} />
        <div role="tablist" aria-label={t.common.audienceTabs} className={styles.tabs}>
          {t.audience.tabs.map((tab, index) => {
            const media = AUDIENCE_MEDIA[tab.key];
            return (
              <PlainButton
                key={tab.key}
                ref={(node) => {
                  tabs.current[index] = node;
                }}
                id={`audience-tab-${tab.key}`}
                role="tab"
                aria-selected={active === index}
                aria-controls={`audience-panel-${tab.key}`}
                tabIndex={active === index ? 0 : -1}
                className={styles.tab}
                onClick={() => setActive(index)}
                onKeyDown={(event) => onTabKey(event, index)}
              >
                <span data-tone={media.tone} className={styles.tabIcon}>
                  <Icon name={media.icon} variant="solid" className={styles.icon} />
                </span>
                {tab.label}
              </PlainButton>
            );
          })}
        </div>
        <div className={styles.panels}>
          {t.audience.tabs.map((tab, index) => {
            const media = AUDIENCE_MEDIA[tab.key];
            const selected = active === index;
            return (
              <div
                key={tab.key}
                role="tabpanel"
                id={`audience-panel-${tab.key}`}
                aria-labelledby={`audience-tab-${tab.key}`}
                aria-hidden={!selected}
                inert={!selected}
                tabIndex={selected ? 0 : -1}
                data-active={selected}
                className={styles.panel}
              >
                <figure className={styles.figure}>
                  <div className={styles.photoFrame} data-scroll-motion="depth">
                    <img
                      src={websitePath(media.src)}
                      alt={tab.photoAlt}
                      width={1200}
                      height={960}
                      loading={loadPhotos ? 'eager' : 'lazy'}
                      decoding="async"
                      style={{ objectPosition: media.focus }}
                      className={styles.photo}
                    />
                  </div>
                  <figcaption className={styles.credit}>
                    {t.audience.photoCredit}:{' '}
                    <a href={media.source} target="_blank" rel="noopener noreferrer">
                      {media.creator} / Unsplash ↗
                    </a>
                  </figcaption>
                </figure>
                <div className={styles.content}>
                  <p className={styles.roleLabel}>{tab.label}</p>
                  <Text render="h3" display="block" className={styles.headline}>
                    {tab.headline}
                  </Text>
                  <Text render="p" display="block" className={styles.summary}>
                    {tab.summary}
                  </Text>
                  <ul className={styles.points}>
                    {tab.points.map((point, pointIndex) => (
                      <li key={tab.pointTitles[pointIndex]} className={styles.point}>
                        <span data-tone={POINT_TONES[pointIndex]} className={styles.pointIcon}>
                          <Icon name={media.points[pointIndex]} variant="solid" className={styles.icon} />
                        </span>
                        <div>
                          <p className={styles.pointTitle}>{tab.pointTitles[pointIndex]}</p>
                          <p className={styles.pointDescription}>{point}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <LinkButton
                    href={websitePath(localizedPath('guide', lang, media.topic))}
                    intent="link"
                    className={styles.cta}
                  >
                    {tab.cta}
                    <span aria-hidden="true">→</span>
                  </LinkButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
