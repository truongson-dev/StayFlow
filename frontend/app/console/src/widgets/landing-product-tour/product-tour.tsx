import { Text } from '@di/ui';
import { Icon, SectionHeading } from '@di/ui/marketing.web';
import { useEffect, useRef, useState } from 'react';
import { getProductTourShots, getProductTourRelated, type DocImage } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { siteLinkHref } from '@/shared/landing-routing';
import { layoutClasses } from '@/shared/landing-styles';
import { ImageLightbox, PlainButton, type ToneIcon } from '@/shared/landing-ui';
import styles from './product-tour.module.css';

const classes = (value: string) => layoutClasses(styles, value);
const TAB_ICONS: ToneIcon[] = [
  { name: 'users', tone: 'blue' },
  { name: 'desk', tone: 'amber' },
  { name: 'users', tone: 'green' },
  { name: 'admin', tone: 'violet' },
];
const FEATURE_ICONS: ToneIcon[][] = [
  [
    { name: 'bell', tone: 'blue' },
    { name: 'clock', tone: 'amber' },
    { name: 'users', tone: 'green' },
  ],
  [
    { name: 'desk', tone: 'blue' },
    { name: 'qr', tone: 'amber' },
    { name: 'users', tone: 'green' },
  ],
  [
    { name: 'clock', tone: 'blue' },
    { name: 'users', tone: 'amber' },
    { name: 'bell', tone: 'green' },
  ],
  [
    { name: 'desk', tone: 'blue' },
    { name: 'users', tone: 'amber' },
    { name: 'admin', tone: 'green' },
  ],
];

/** Roles stay manual; the selected role cycles through three feature explanations. */
export default function ProductTour() {
  const { t, lang } = useI18n();
  const items = t.nav.solutions.items;
  const copy = t.productTour;
  const [active, setActive] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [enlargedShot, setEnlargedShot] = useState<DocImage | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reduced, setReduced] = useState(true);
  const [readySources, setReadySources] = useState<string[]>([]);
  const section = useRef<HTMLElement>(null);
  const item = items[active];
  const role = copy.roles[active];
  const shots = item && 'page' in item && item.topic ? getProductTourShots(item.topic, lang) : [];
  const related = item && 'page' in item && item.topic ? getProductTourRelated(item.topic, lang) : [];
  const shot = shots[imageIndex];
  const running =
    !enlargedShot &&
    !hovered &&
    !focused &&
    visible &&
    pageVisible &&
    !reduced &&
    shots.every((image) => readySources.includes(image.src));
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReduced(media.matches);
    const visibility = () => setPageVisible(!document.hidden);
    motion();
    visibility();
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.25)),
      { threshold: [0, 0.25] },
    );
    if (section.current) observer.observe(section.current);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  const selectStep = (index: number) => {
    setImageIndex(index);
  };
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const zoom = useRef<HTMLButtonElement>(null);
  const [enlargedTitle, setEnlargedTitle] = useState('');
  if (!item || !role) return null;
  const selectRole = (index: number) => {
    setActive(index);
    setHovered(false);
    setFocused(false);
    selectStep(0);
  };

  return (
    <section ref={section} id="trai-nghiem" className={classes('section-y')}>
      <div className={`${classes('container-page')} ${styles.container}`}>
        <SectionHeading title={copy.title} desc={copy.desc} />
        <div role="tablist" aria-label={t.nav.solutions.label} className={styles.tabs}>
          {items.map((tab, i) => (
            <PlainButton
              key={tab.label}
              role="tab"
              id={`tour-tab-${i}`}
              aria-selected={i === active}
              aria-controls="tour-panel"
              tabIndex={i === active ? 0 : -1}
              ref={(element) => {
                tabs.current[i] = element;
              }}
              onClick={() => selectRole(i)}
              onKeyDown={(event) => {
                let next: number;
                if (event.key === 'ArrowRight') next = (i + 1) % items.length;
                else if (event.key === 'ArrowLeft') next = (i - 1 + items.length) % items.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = items.length - 1;
                else return;
                event.preventDefault();
                selectRole(next);
                tabs.current[next]?.focus();
              }}
              className={styles.tab}
            >
              <span data-tone={TAB_ICONS[i]?.tone} className={styles.icon}>
                <Icon name={TAB_ICONS[i]?.name} variant="solid" />
              </span>
              {copy.roles[i]?.label}
            </PlainButton>
          ))}
        </div>
        <div
          id="tour-panel"
          role="tabpanel"
          aria-labelledby={`tour-tab-${active}`}
          className={styles.panel}
          onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
          }}
        >
          {shot && (
            <div className={styles.preview} data-frame={shot.frame} data-scroll-motion="depth">
              <div className={styles.composition} data-wide={active === 3}>
                <div
                  className={styles.stage}
                  data-device={active === 3 ? 'laptop' : active === 1 ? 'browser' : 'phone'}
                >
                  <div className={styles.device}>
                    <div className={styles.deviceChrome} aria-hidden="true">
                      <span />
                    </div>
                    <div className={styles.deviceScreen}>
                      {shots.map((image, index) => (
                        <img
                          key={image.src}
                          src={websitePath(image.src)}
                          alt={image.src === shot.src ? image.alt : ''}
                          aria-hidden={image.src !== shot.src}
                          data-active={image.src === shot.src}
                          data-frame={image.frame}
                          className={styles.shot}
                          loading={visible || index === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          onLoad={async (event) => {
                            try {
                              await event.currentTarget.decode();
                            } catch {
                              /* Loaded browsers may not support decoding. */
                            }
                            setReadySources((sources) =>
                              sources.includes(image.src) ? sources : [...sources, image.src],
                            );
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className={styles.deviceFoot} aria-hidden="true" />
                </div>
                <div className={styles.related}>
                  {related.map((image) => (
                    <PlainButton
                      key={image.src}
                      className={styles.relatedItem}
                      onClick={() => {
                        setEnlargedShot(image);
                        setEnlargedTitle(image.alt);
                      }}
                      aria-label={`${image.alt} — ${copy.zoom}`}
                    >
                      <span className={styles.relatedScreen} data-wide={image.frame === 'screen'}>
                        <img src={websitePath(image.src)} alt="" loading="lazy" decoding="async" />
                      </span>
                      <span className={styles.relatedCaption}>
                        {image.alt}
                        <span aria-hidden>↗</span>
                      </span>
                    </PlainButton>
                  ))}
                </div>
              </div>
              <div className={styles.controls}>
                <span className={styles.caption}>{role.shots[imageIndex]}</span>
                <PlainButton
                  ref={zoom}
                  onClick={() => {
                    setEnlargedShot(shot);
                    setEnlargedTitle(role.shots[imageIndex] ?? copy.zoom);
                  }}
                  className={styles.zoom}
                >
                  {copy.zoom}
                </PlainButton>
              </div>
            </div>
          )}
          <div
            className={styles.copy}
            key={active}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
          >
            <Text render="h3" display="block" className={styles.title}>
              {role.title}
            </Text>
            <div className={styles.steps}>
              {role.features.map((feature, i) => (
                <div className={styles.step} key={feature} data-active={imageIndex === i}>
                  <span className={styles.track} aria-hidden>
                    {imageIndex === i && (
                      <span
                        key={`${active}-${imageIndex}`}
                        className={styles.progress}
                        data-reduced={reduced}
                        style={{ animationPlayState: running ? 'running' : 'paused' }}
                        onAnimationEnd={() => {
                          if (running) setImageIndex((index) => (index + 1) % role.features.length);
                        }}
                      />
                    )}
                  </span>
                  <div className={styles.stepBody}>
                    <PlainButton
                      className={styles.stepButton}
                      aria-expanded={imageIndex === i}
                      aria-controls={`tour-detail-${active}-${i}`}
                      onClick={() => selectStep(i)}
                    >
                      <span className={styles.icon} data-tone={FEATURE_ICONS[active]?.[i]?.tone}>
                        <Icon name={FEATURE_ICONS[active]?.[i]?.name} variant="solid" />
                      </span>
                      {feature}
                    </PlainButton>
                    <div id={`tour-detail-${active}-${i}`} className={styles.detailWrap} aria-hidden={imageIndex !== i}>
                      <div className={styles.detailInner}>
                        <p className={styles.detail}>{role.details[i]}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <a href={siteLinkHref(item, lang, true)} className={styles.link}>
              {copy.guideCta}
              <span aria-hidden>→</span>
            </a>
          </div>
        </div>
        <ImageLightbox
          image={enlargedShot}
          title={enlargedTitle}
          closeLabel={copy.close}
          onClose={() => setEnlargedShot(null)}
        />
      </div>
    </section>
  );
}
