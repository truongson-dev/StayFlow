import { Text } from '@di/ui';
import { ZALO_URL } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { websitePath } from '@/shared/landing-platform';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './cta-band.module.css';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Closing call to action: a full-width brand band with the trial and a Zalo consultation. */
export default function CtaBand() {
  const { t } = useI18n();
  const c = t.ctaBand;

  return (
    <section aria-labelledby="cta-band-title" className={marketingClasses('cta-band')}>
      <div className={marketingClasses('container-page cta-band-inner reveal')}>
        <div className={marketingClasses('cta-band-copy')}>
          <Text render="h2" display="block" id="cta-band-title" className={marketingClasses('cta-band-title')}>
            {c.title}
          </Text>
          <Text render="p" display="block" className={marketingClasses('cta-band-desc')}>
            {c.desc}
          </Text>
        </div>
        <div className={marketingClasses('cta-band-actions')}>
          {/* Native anchors: the band owns its inverted colors instead of re-coloring shared controls. */}
          <a href={websitePath('/dung-thu')} className={marketingClasses('cta-band-button cta-band-primary')}>
            {c.primary}
          </a>
          <a
            href={ZALO_URL}
            target="_blank"
            rel="noopener"
            className={marketingClasses('cta-band-button cta-band-secondary')}
          >
            {c.secondary}
          </a>
        </div>
      </div>
    </section>
  );
}
