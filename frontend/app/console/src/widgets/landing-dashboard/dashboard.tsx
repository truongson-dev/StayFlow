import { useEffect, useRef, useState } from 'react';
import { Text } from '@di/ui';
import { Icon } from '@di/ui/marketing.web';
import { DASHBOARD_SLIDES, type DocImage } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { layoutClasses } from '@/shared/landing-styles';
import { ImageLightbox, PlainButton, type ToneIcon } from '@/shared/landing-ui';
import styles from './dashboard.module.css';

const ICONS: ToneIcon[] = [
  { name: 'desk', tone: 'teal' },
  { name: 'clock', tone: 'amber' },
  { name: 'users', tone: 'blue' },
  { name: 'bell', tone: 'amber' },
];
const SOURCES = [...new Set(DASHBOARD_SLIDES.flatMap((slide) => [...slide.images]))];

export default function Dashboard() {
  const { t } = useI18n();
  const d = t.dashboard;
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reduced, setReduced] = useState(true);
  const [focused, setFocused] = useState(false);
  const [ready, setReady] = useState<string[]>([]);
  const [image, setImage] = useState<DocImage | null>(null);
  const section = useRef<HTMLElement>(null);
  const selected = DASHBOARD_SLIDES[active]!;
  const running =
    visible && pageVisible && !reduced && !focused && !image && SOURCES.every((src) => ready.includes(src));
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReduced(media.matches);
    const visibility = () => setPageVisible(!document.hidden);
    motion();
    visibility();
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(Boolean(entry && entry.intersectionRatio >= 0.25)),
      { threshold: [0, 0.25] },
    );
    if (section.current) observer.observe(section.current);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setActive((index) => (index + 1) % DASHBOARD_SLIDES.length), 4000);
    return () => window.clearTimeout(timer);
  }, [active, running]);
  return (
    <section ref={section} id="dashboard" className={layoutClasses(styles, 'section-y')}>
      <div
        className={`${layoutClasses(styles, 'container-page')} ${styles.layout}`}
        onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
      >
        <div className={styles.copy}>
          <Text render="h2" display="block" className={styles.title}>
            {d.title}
          </Text>
          <Text render="p" display="block" className={styles.description}>
            {d.desc}
          </Text>
          <ul className={styles.features}>
            {d.points.map((point, index) => (
              <li key={d.pointTitles[index]}>
                <div className={styles.feature} data-active={selected.feature === index}>
                  <span className={styles.icon} data-tone={ICONS[index]?.tone}>
                    <Icon name={ICONS[index]?.name} variant="solid" />
                  </span>
                  <span className={styles.featureText}>
                    <strong>{d.pointTitles[index]}</strong>
                    <span>{point}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            <Icon name="check" />
            {d.note}
          </p>
        </div>
        <div className={styles.gallery} aria-label={d.imageAlt} data-scroll-motion="from-right">
          <div className={styles.stage} data-visible={visible}>
            {DASHBOARD_SLIDES.map((slide, index) => (
              <div
                key={d.galleryLabels[index]}
                className={styles.slide}
                data-active={index === active}
                data-wide={slide.images[0].includes('console-')}
                aria-hidden={index !== active}
                inert={index !== active}
              >
                {slide.images.map((src, imageIndex) => (
                  <figure key={src} className={styles.figure}>
                    <PlainButton
                      className={styles.imageButton}
                      aria-label={`${t.productTour.zoom}: ${d.imageLabels[index]?.[imageIndex]}`}
                      onClick={() =>
                        setImage({
                          src,
                          alt: d.imageLabels[index]?.[imageIndex] ?? d.imageAlt,
                          frame: src.includes('console-') ? 'screen' : 'phone',
                        })
                      }
                    >
                      <img
                        src={websitePath(src)}
                        alt={d.imageLabels[index]?.[imageIndex]}
                        loading={visible ? 'eager' : 'lazy'}
                        decoding="async"
                        onLoad={async (event) => {
                          try {
                            await event.currentTarget.decode();
                          } catch {
                            /* Already loaded or decoding unavailable. */
                          }
                          setReady((sources) => (sources.includes(src) ? sources : [...sources, src]));
                        }}
                      />
                    </PlainButton>
                    <figcaption>{d.imageLabels[index]?.[imageIndex]}</figcaption>
                  </figure>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <ImageLightbox
        image={image}
        title={image?.alt ?? ''}
        closeLabel={t.productTour.close}
        onClose={() => setImage(null)}
      />
    </section>
  );
}
