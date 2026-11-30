import { Button, ChevronDown, Globe, Text } from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { localeLabels, locales, setLocale, useConsoleText, useLocale } from '@/shared/i18n';
import styles from './language-menu.module.css';

/**
 * Compact Console locale switcher: a pill trigger over the shared single-choice menu. With `collapseOnNarrow`
 * (the shell header) the pill shrinks to its globe icon below the desktop layout, leaving the page title room;
 * the accessible name keeps the current language.
 */
export function LanguageMenu({ collapseOnNarrow = false }: { collapseOnNarrow?: boolean }) {
  const locale = useLocale();
  const { t } = useConsoleText();
  return (
    <CardActionsMenu
      label={t('Ngôn ngữ')}
      width={160}
      options={locales.map((option) => ({
        label: localeLabels[option],
        lang: option,
        selected: option === locale,
        onSelect: () => setLocale(option),
      }))}
      trigger={({ expanded, controls, onPress }) => (
        <Button
          intent="outline"
          className={collapseOnNarrow ? `${styles.trigger} ${styles.collapsible}` : styles.trigger}
          aria-haspopup="menu"
          aria-expanded={expanded}
          aria-controls={controls}
          aria-label={`${t('Ngôn ngữ')}: ${localeLabels[locale]}`}
          onPress={onPress}
        >
          <Globe size={15} color="$color" />
          <span className={styles.detail}>
            <Text fontSize={14} fontWeight="600">
              {localeLabels[locale]}
            </Text>
            <ChevronDown size={14} color="$color" />
          </span>
        </Button>
      )}
    />
  );
}
