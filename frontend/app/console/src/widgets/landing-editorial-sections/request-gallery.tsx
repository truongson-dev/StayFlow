import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import styles from './request-gallery.module.css';

const PHOTOS = ['hotel-fragmented-operation', 'request-housekeeping', 'request-maintenance'];

/** Auto-advance only while visible; hover, focus and reduced motion pause playback. */
export function RequestGallery() {
  const { t } = useI18n();
  const copy = t.problems.gallery;
  const [active, setActive] = useState(0);
  const figure = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(media.matches);
    const updateVisibility = () => setPageVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    media.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), {
      threshold: 0.25,
    });
    if (figure.current) observer.observe(figure.current);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (paused || !visible || !pageVisible || reducedMotion) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % PHOTOS.length), 5000);
    return () => window.clearInterval(timer);
  }, [paused, visible, pageVisible, reducedMotion]);

  const touch = useRef<{ x: number; y: number } | null>(null);
  const move = (delta: number) => setActive((current) => (current + delta + PHOTOS.length) % PHOTOS.length);
  return (
    <figure
      ref={figure}
      className={styles.gallery}
      aria-label={copy.label}
      tabIndex={0}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={(event) => setPaused(event.currentTarget.contains(document.activeElement))}
      onFocus={() => setPaused(true)}
      onBlur={(event) => setPaused(event.currentTarget.matches(':hover'))}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          move(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}
    >
      <div
        className={styles.frame}
        data-scroll-motion="from-left"
        onTouchStart={(event) => {
          const point = event.touches[0];
          touch.current = point ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          const end = event.changedTouches[0];
          if (
            start &&
            end &&
            Math.abs(end.clientX - start.x) > 50 &&
            Math.abs(end.clientX - start.x) > Math.abs(end.clientY - start.y)
          )
            move(end.clientX < start.x ? 1 : -1);
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
      >
        {PHOTOS.map((photo, index) => (
          <img
            key={photo}
            src={websitePath(`/team/${photo}.webp`)}
            width={1400}
            height={1050}
            alt={index === active ? copy.slides[index]?.alt : ''}
            aria-hidden={index !== active}
            loading="lazy"
            decoding="async"
            draggable={false}
            data-active={index === active}
          />
        ))}
      </div>
      <figcaption className={styles.caption}>{copy.slides[active]?.caption}</figcaption>
    </figure>
  );
}
