import { Text } from '@di/ui';
import { Icon } from '@di/ui/marketing.web';
import styles from './feature-column.module.css';

/** Icon colors defined by the website theme (`--tone-*`); `teal` is the brand tone. */
export type IconTone = 'teal' | 'blue' | 'amber' | 'green' | 'violet' | 'rose';
export type ToneIcon = { name: string; tone: IconTone };

/**
 * Copy column of the two-column landing sections: overline, title, description, then the points as a 2×2 grid of
 * small icon cards and a closing note. `icons` follows the order of `points`; each icon has its own tone.
 */
export function FeatureColumn({
  overline,
  title,
  desc,
  points,
  icons,
  note,
  className,
  pointTitles,
  solidIcons = false,
}: {
  overline: string;
  title: string;
  desc: string;
  points: string[];
  icons: ToneIcon[];
  note: string;
  className?: string;
  pointTitles?: string[];
  solidIcons?: boolean;
}) {
  return (
    <div className={className}>
      <span className={styles.overline}>{overline}</span>
      <Text render="h2" display="block" className={styles.title}>
        {title}
      </Text>
      <Text render="p" display="block" className={styles.desc}>
        {desc}
      </Text>
      <ul className={styles.points} data-solid={solidIcons || undefined}>
        {points.map((point, i) => (
          <li key={point} className={styles.point}>
            <span className={styles['point-icon']} data-tone={icons[i]?.tone ?? 'teal'}>
              <Icon
                name={icons[i]?.name ?? 'check'}
                variant={solidIcons ? 'solid' : 'outline'}
                className={styles['point-glyph']}
              />
            </span>
            <span className={styles['point-text']}>
              {pointTitles?.[i] && <strong className={styles['point-title']}>{pointTitles[i]}</strong>}
              {point}
            </span>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        <Icon name="check" className={styles['note-icon']} />
        {note}
      </p>
    </div>
  );
}
