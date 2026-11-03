import { ZALO_URL } from '@/shared/landing-content';
import { useI18n } from '@/shared/landing-i18n';
import { ZaloIcon } from '@/shared/landing-ui';
import styles from './zalo-float.module.css';

/** Chat button that stays in the bottom-right corner of every page and opens a Zalo chat with StayFlow. */
export default function ZaloFloat() {
  const { t } = useI18n();
  const label = t.common.zaloChat;

  return (
    <a href={ZALO_URL} target="_blank" rel="noopener" className={styles.zalo} aria-label={label} title={label}>
      <ZaloIcon className={styles.icon} />
    </a>
  );
}
