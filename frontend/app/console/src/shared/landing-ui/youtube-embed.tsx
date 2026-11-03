import { useState } from 'react';
import { PlainButton } from './plain-button';
import { websitePath } from '@/shared/landing-platform';
import styles from './youtube-embed.module.css';

/** Shows the poster until the visitor presses play, so no YouTube player loads with the page. The poster is a
    local `public/thumbnails/<thumbnail>.webp`, so nothing reaches YouTube or Google before that press.
    Mount it with `key={videoId}` to reset the poster when the video changes; `autoPlay` skips the poster for a
    video the visitor has just picked. */
export function YoutubeEmbed({
  videoId,
  thumbnail,
  title,
  playLabel,
  autoPlay = false,
  appearance = 'default',
}: {
  videoId: string;
  thumbnail: string;
  title: string;
  playLabel: string;
  autoPlay?: boolean;
  appearance?: 'default' | 'editorial';
}) {
  const [playing, setPlaying] = useState(autoPlay);
  const [loaded, setLoaded] = useState(false);
  const poster = websitePath(`/thumbnails/${thumbnail}.webp`);

  return (
    <div className={styles.frame} data-appearance={appearance}>
      {playing ? (
        <>
          {/* The poster stays under the player until it has loaded, so the frame never shows a bare black box. */}
          <img className={styles.thumbnail} src={poster} alt="" decoding="async" />
          <iframe
            className={`${styles.layer} ${styles.player} ${loaded ? '' : styles.pending}`}
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setLoaded(true)}
          />
        </>
      ) : (
        <PlainButton className={styles.layer} onClick={() => setPlaying(true)} aria-label={`${playLabel}: ${title}`}>
          <span className={styles.poster}>
            <img className={styles.thumbnail} src={poster} alt="" loading="lazy" decoding="async" />
            <span className={styles.play} aria-hidden>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
              </svg>
            </span>
          </span>
        </PlainButton>
      )}
    </div>
  );
}
