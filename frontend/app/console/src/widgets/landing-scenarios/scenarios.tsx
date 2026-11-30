import { Text } from '@di/ui';
import { Icon, SectionHeading } from '@di/ui/marketing.web';
import { type CSSProperties, useEffect, useRef } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './scenarios.module.css';

const SCENES = {
  homestay: { icon: 'bed', tone: 'amber', photo: '/team/scenario-homestay.webp', focus: '50% 65%' },
  hotel: { icon: 'building', tone: 'blue', photo: '/team/reception-checkin.jpg', focus: '50% 45%' },
  apartment: { icon: 'building', tone: 'green', photo: '/team/canhodichvu.jpg', focus: '50% 55%' },
} as const;

/** The flow is illustrative: all copy stays readable while CSS animates only decorative dots and rails. */
export default function Scenarios() {
  const { t } = useI18n();
  const s = t.scenarios;
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const stories = section.current?.querySelectorAll<HTMLElement>('[data-scenario]');
    if (!stories || !('IntersectionObserver' in window)) return;
    const visible = new Set<Element>();
    const sync = () => {
      for (const story of stories) story.dataset.running = String(visible.has(story) && !document.hidden);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visible.add(entry.target);
          } else visible.delete(entry.target);
        }
        sync();
      },
      { threshold: 0.12 },
    );
    stories.forEach((story) => observer.observe(story));
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return (
    <section ref={section} id="tinh-huong" className={layoutClasses(styles, 'section-y scenarios')}>
      <div className={layoutClasses(styles, 'container-page')}>
        <SectionHeading title={s.title} desc={s.desc} />
        <p className={styles.note}>{s.note}</p>
        <div className={styles.stories}>
          {s.items.map((item, index) => {
            const scene = SCENES[item.kind];
            return (
              <article
                key={item.kind}
                data-scenario={item.kind}
                className={styles.story}
                style={{ '--flow-delay': `${index * 400}ms` } as CSSProperties}
              >
                <div className={styles.photoFrame} data-scroll-motion="horizontal" data-motion-order={index}>
                  <img
                    src={websitePath(scene.photo)}
                    alt={item.photoAlt}
                    loading="lazy"
                    decoding="async"
                    width={1000}
                    height={667}
                    style={{ objectPosition: scene.focus }}
                    className={styles.photo}
                  />
                </div>
                <div className={styles.heading}>
                  <span className={styles.kindIcon} data-tone={scene.tone}>
                    <Icon name={scene.icon} variant="solid" className={styles.icon} />
                  </span>
                  <p className={styles.role}>{item.title}</p>
                </div>
                <Text render="h3" display="block" className={styles.title}>
                  {item.situation}
                </Text>
                <ol className={styles.flow} aria-label={s.flowLabel}>
                  {item.steps.map((step, stepIndex) => (
                    <li key={step.title} className={styles.step}>
                      <div className={styles.path} aria-hidden="true">
                        <span className={styles.dot}>
                          <span className={styles.dotFill} />
                          {stepIndex === 2 && <Icon name="check" className={styles.done} />}
                        </span>
                        {stepIndex < 2 && (
                          <span className={styles.rail}>
                            <span />
                            <i className={styles.signal} />
                          </span>
                        )}
                      </div>
                      <p className={styles.stepTitle}>{step.title}</p>
                    </li>
                  ))}
                </ol>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
