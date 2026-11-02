import { Icon } from '@di/ui/marketing.web';
import { useLocation } from 'react-router-dom';
import { useI18n, type SiteLink } from '@/shared/landing-i18n';
import { isExternalLink, localizedPath, siteLinkHref } from '@/shared/landing-routing';
import type { ToneIcon } from '@/shared/landing-ui';
import controls from './header-controls.module.css';
import styles from './mega-menu.module.css';

export type MenuPanel = 'solutions' | 'support';

/** Same order as `nav.solutions.items`: guest, front desk, staff app, admin site. */
const SOLUTION_ICONS: ToneIcon[] = [
  { name: 'qr', tone: 'blue' },
  { name: 'desk', tone: 'amber' },
  { name: 'broom', tone: 'green' },
  { name: 'admin', tone: 'violet' },
];

/** Resolves menu links for the current page and language; marks the document page being viewed. */
export function useSiteLink() {
  const { lang } = useI18n();
  const { pathname } = useLocation();
  const isHome = pathname === '/';
  return (link: SiteLink) => ({
    href: siteLinkHref(link, lang, isHome),
    ...(isExternalLink(link) ? { target: '_blank', rel: 'noopener' } : {}),
    'aria-current':
      'page' in link && pathname === localizedPath(link.page, lang, link.topic) ? ('page' as const) : undefined,
  });
}

export function PanelTrigger({
  panel,
  open,
  onToggle,
  onOpen,
  children,
}: {
  panel: MenuPanel;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      className={`${controls['nav-link']} ${styles.trigger}`}
      id={`menu-trigger-${panel}`}
      aria-expanded={open}
      aria-controls={`menu-panel-${panel}`}
      onClick={(event) => {
        // A mouse click must not undo the menu that just opened on hover.
        // Touch and keyboard activation still toggle the disclosure.
        if ((event.nativeEvent as PointerEvent).pointerType === 'mouse') onOpen();
        else onToggle();
      }}
    >
      {children}
      <ChevronIcon />
    </button>
  );
}

/** Desktop link groups are anchored under their trigger; links keep native keyboard navigation. */
export function MenuPanelContent({ panel, onNavigate }: { panel: MenuPanel; onNavigate: () => void }) {
  const { t } = useI18n();
  const linkProps = useSiteLink();
  const solutions = t.nav.solutions;

  if (panel === 'support') {
    return (
      <div id="menu-panel-support" className={styles.panel}>
        <ul className={styles['support-grid']}>
          {t.nav.support.items.map((link) => (
            <li key={link.label}>
              <a {...linkProps(link)} onClick={onNavigate} className={styles['support-link']}>
                {link.label}
                <ArrowIcon />
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div id="menu-panel-solutions" className={styles.panel}>
      <div className={styles['solutions-layout']}>
        <ul className={styles['solutions-grid']}>
          {solutions.items.map((item, i) => (
            <li key={item.label}>
              <a {...linkProps(item)} onClick={onNavigate} className={styles.solution}>
                <span className={styles['solution-icon']} data-tone={SOLUTION_ICONS[i]?.tone}>
                  <Icon name={SOLUTION_ICONS[i]?.name} variant="solid" className={styles['solution-glyph']} />
                </span>
                <span className={styles['solution-text']}>
                  <span className={styles['solution-title']}>{item.label}</span>
                  <span className={styles['solution-desc']}>{item.desc}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <a
          {...linkProps({ label: solutions.featured.cta, href: solutions.featured.href })}
          onClick={onNavigate}
          className={styles.featured}
        >
          <span className={styles['featured-title']}>{solutions.featured.title}</span>
          <span className={styles['featured-desc']}>{solutions.featured.desc}</span>
          <span className={styles['featured-cta']}>
            {solutions.featured.cta}
            <ArrowIcon />
          </span>
        </a>
      </div>
    </div>
  );
}

/** Mobile menu groups: native disclosure, collapsed until tapped, so the menu stays short. */
export function MobileMenuGroup({ panel, onNavigate }: { panel: MenuPanel; onNavigate: () => void }) {
  const { t } = useI18n();
  const linkProps = useSiteLink();
  const group = panel === 'solutions' ? t.nav.solutions : t.nav.support;

  return (
    <details className={styles['mobile-group']}>
      <summary className={`${controls['nav-link']} ${controls['menu-link']} ${styles['mobile-summary']}`}>
        {group.label}
        <ChevronIcon />
      </summary>
      <ul className={styles['mobile-list']}>
        {group.items.map((link) => (
          <li key={link.label}>
            <a {...linkProps(link)} onClick={onNavigate} className={`${controls['nav-link']} ${controls['menu-link']}`}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 24 24" className={styles.chevron} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" className={styles.arrow} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
