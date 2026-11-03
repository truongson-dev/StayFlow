import { useState } from 'react';
import { Icon, LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { LANDING_VIDEOS, YOUTUBE_CHANNEL_URL } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { localizedPath } from '@/shared/landing-routing';
import { layoutClasses } from '@/shared/landing-styles';
import { PlainButton, type ToneIcon, YoutubeEmbed } from '@/shared/landing-ui';
import styles from './video-demo.module.css';

const VIDEO_ICONS: ToneIcon[] = [
  { name: 'users', tone: 'teal' },
  { name: 'bed', tone: 'amber' },
  { name: 'broom', tone: 'green' },
  { name: 'wrench', tone: 'blue' },
  { name: 'chart', tone: 'violet' },
  { name: 'target', tone: 'rose' },
];

/** One selected demo, with the player on the left and the topic picker on the right. */
export default function VideoDemo() {
  const { t, lang } = useI18n();
  const v = t.videoDemo;
  const [index, setIndex] = useState(0);
  const video = LANDING_VIDEOS[index];
  if (!video) return null;

  return (
    <section id="xem-demo" aria-labelledby="video-demo-heading" className={layoutClasses(styles, 'section-y')}>
      <div className={`${layoutClasses(styles, 'container-page')} ${styles.layout}`}>
        <div className={styles.media} data-scroll-motion="from-left">
          <div id="video-demo-player">
            <YoutubeEmbed
              key={video.id}
              videoId={video.id}
              thumbnail={video.thumbnail}
              title={video.title}
              playLabel={v.playLabel}
              appearance="editorial"
            />
          </div>
          <div className={styles.caption} aria-live="polite">
            <Text render="h3" display="block" className={styles.videoTitle}>
              {video.label}
            </Text>
            <Text render="p" display="block" className={styles.summary}>
              {video.summary}
            </Text>
          </div>
          <LinkButton
            href={YOUTUBE_CHANNEL_URL}
            target="_blank"
            rel="noopener"
            intent="link"
            className={styles.channel}
          >
            <span className={styles.youtube} aria-hidden="true">
              ▶
            </span>
            {v.channelCta}
            <span aria-hidden="true">↗</span>
          </LinkButton>
          {v.languageNote && <p className={styles.languageNote}>{v.languageNote}</p>}
        </div>
        <div className={styles.content}>
          <span className={styles.overline}>{v.overline}</span>
          <Text id="video-demo-heading" render="h2" display="block" className={styles.title}>
            {v.title}
          </Text>
          <Text render="p" display="block" className={styles.description}>
            {v.desc}
          </Text>
          <ul aria-label={v.listAria} className={styles.list}>
            {LANDING_VIDEOS.map((item, i) => (
              <li key={item.id}>
                <PlainButton
                  aria-pressed={i === index}
                  aria-controls="video-demo-player"
                  onClick={() => setIndex(i)}
                  className={styles.item}
                >
                  <span className={styles.icon} data-tone={VIDEO_ICONS[i]?.tone}>
                    <Icon name={VIDEO_ICONS[i]?.name} variant="solid" />
                  </span>
                  <span>{item.label}</span>
                  <span className={styles.chevron} aria-hidden="true">
                    ›
                  </span>
                </PlainButton>
              </li>
            ))}
          </ul>
          <LinkButton href={websitePath(localizedPath('guide', lang))} intent="link" className={styles.guide}>
            {v.guideCta}
            <span aria-hidden="true">→</span>
          </LinkButton>
        </div>
      </div>
    </section>
  );
}
