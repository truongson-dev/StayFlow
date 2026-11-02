import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { PlainButton } from '@/shared/landing-ui';
import styles from './contact.module.css';

const PHOTOS = [
  { file: 'lobby', author: 'Frames For Your Heart', source: 'zSG-kd-L6vw' },
  { file: 'lounge', author: 'Giu Vicente', source: '0Kkv20z795A' },
  { file: 'reception', author: 'Neon Wang', source: 'kfnWOD1Tbp8' },
] as const;

/** Decorative photography only; submission remains owned by the registration form. */
export function ContactScene({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const section = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [loadedPhotos, setLoadedPhotos] = useState<number[]>([]);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reduced, setReduced] = useState(true);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReduced(media.matches);
    const visibility = () => setPageVisible(!document.hidden);
    motion();
    visibility();
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    const preload = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
          preload.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)));
    if (section.current) {
      preload.observe(section.current);
      observer.observe(section.current);
    }
    return () => {
      preload.disconnect();
      observer.disconnect();
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (!visible || !pageVisible || reduced || paused || focused || loadedPhotos.length < 2) return;
    const timer = window.setTimeout(() => {
      // Failed/unloaded images never replace a readable frame.
      for (let offset = 1; offset < PHOTOS.length; offset++) {
        const next = (active + offset) % PHOTOS.length;
        if (loadedPhotos.includes(next)) {
          setActive(next);
          break;
        }
      }
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [active, loadedPhotos, visible, pageVisible, reduced, paused, focused]);

  return (
    <section
      id="dang-ky"
      ref={section}
      className={styles.scene}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className={styles.backdrop} aria-hidden="true">
        {PHOTOS.map(
          (photo, index) =>
            (near || index === 0) && (
              <img
                key={photo.file}
                src={websitePath(`/contact/${photo.file}.webp`)}
                className={styles.photo}
                data-active={index === active}
                alt=""
                loading={near ? 'eager' : 'lazy'}
                decoding="async"
                width={1920}
                height={1080}
                onLoad={async (event) => {
                  try {
                    await event.currentTarget.decode();
                  } catch {
                    return;
                  }
                  setLoadedPhotos((current) => (current.includes(index) ? current : [...current, index]));
                }}
              />
            ),
        )}
      </div>
      <div className={styles.sceneContent}>
        {children}
        <div className={styles.galleryFooter}>
          <div className={styles.galleryControls}>
            {PHOTOS.map((photo, index) => (
              <PlainButton
                key={photo.file}
                className={styles.dot}
                aria-label={`${t.form.viewPhoto} ${index + 1}`}
                aria-pressed={active === index}
                disabled={!loadedPhotos.includes(index)}
                onClick={() => {
                  setActive(index);
                  setPaused(true);
                }}
              >
                <span aria-hidden="true" />
              </PlainButton>
            ))}
            {!reduced && (
              <PlainButton
                className={styles.playback}
                aria-label={paused ? t.form.resumePhotos : t.form.pausePhotos}
                onClick={() => setPaused((value) => !value)}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  {paused ? <path d="m5 3 8 5-8 5Z" /> : <path d="M4 3h3v10H4zm5 0h3v10H9z" />}
                </svg>
              </PlainButton>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
