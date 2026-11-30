import { websitePath } from '@/shared/landing-platform';
import { LinkButton } from '@di/ui/marketing.web';
import { LanguageMenu } from './language-menu';
import { ThemeToggle } from './theme-toggle';
import controls from './header-controls.module.css';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './navigation.module.css';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { MenuPanelContent, MobileMenuGroup, PanelTrigger, useSiteLink, type MenuPanel } from './mega-menu';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

const BROCHURE_NAV_ENABLED = true;

// Brochure là route /brochure của chính landing (widgets/brochure). Mở tab mới vì
// viewer flipbook chiếm toàn màn hình, không có navbar để quay lại.
const BROCHURE_URL = websitePath('/brochure');

export default function Navbar({ consoleUrl }: { consoleUrl: string }) {
  const { t } = useI18n();
  const linkProps = useSiteLink();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<MenuPanel | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const togglePanel = (next: MenuPanel) => setPanel((current) => (current === next ? null : next));
  const closePanel = () => setPanel(null);

  // An open panel closes on Escape or on a press anywhere outside the header.
  useEffect(() => {
    if (!panel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      headerRef.current?.querySelector<HTMLButtonElement>(`#menu-trigger-${panel}`)?.focus();
      setPanel(null);
    };
    const onPointer = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setPanel(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [panel]);

  return (
    <header
      ref={headerRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) closePanel();
      }}
      className={marketingClasses('site-header fixed inset-x-0 top-0 z-50')}
    >
      <nav className={marketingClasses('container-page flex h-16 items-center justify-between gap-4 md:h-[72px]')}>
        <LinkButton
          noTextWrap
          href={linkProps({ label: 'StayFlow', href: '#top' }).href}
          className={marketingClasses('flex shrink-0 items-center gap-2.5')}
        >
          <img
            src={websitePath('/diid-logo.png')}
            alt="StayFlow"
            className={marketingClasses('h-9 w-9 rounded-xl shadow-sm')}
          />
          <span className={marketingClasses('text-lg font-extrabold tracking-tight text-ink')}>StayFlow</span>
        </LinkButton>

        <ul className={marketingClasses('hidden items-center gap-0.5 xl:flex')}>
          <li
            className={styles['dropdown-anchor']}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setPanel('solutions');
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') closePanel();
            }}
          >
            <PanelTrigger
              panel="solutions"
              open={panel === 'solutions'}
              onOpen={() => setPanel('solutions')}
              onToggle={() => togglePanel('solutions')}
            >
              {t.nav.solutions.label}
            </PanelTrigger>
            {panel === 'solutions' && (
              <div className={styles.dropdown} data-panel="solutions">
                <MenuPanelContent panel="solutions" onNavigate={closePanel} />
              </div>
            )}
          </li>
          {t.nav.menu.map((m) => (
            <li key={m.label} onPointerEnter={closePanel}>
              <a {...linkProps(m)} className={controls['nav-link']}>
                {m.label}
              </a>
            </li>
          ))}
          <li
            className={styles['dropdown-anchor']}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setPanel('support');
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') closePanel();
            }}
          >
            <PanelTrigger
              panel="support"
              open={panel === 'support'}
              onOpen={() => setPanel('support')}
              onToggle={() => togglePanel('support')}
            >
              {t.nav.support.label}
            </PanelTrigger>
            {panel === 'support' && (
              <div className={styles.dropdown} data-panel="support">
                <MenuPanelContent panel="support" onNavigate={closePanel} />
              </div>
            )}
          </li>
          {BROCHURE_NAV_ENABLED && (
            <li>
              <a href={BROCHURE_URL} target="_blank" rel="noopener" className={controls['nav-link']}>
                {t.nav.brochure}
                <ExternalIcon />
              </a>
            </li>
          )}
        </ul>

        <div className={marketingClasses('flex shrink-0 items-center gap-2')} onPointerEnter={closePanel}>
          <ThemeToggle />

          <LanguageMenu />

          {/* Public link to Owner Console; no credentials or website query are forwarded. */}
          {consoleUrl && (
            <a href={consoleUrl} className={`${controls['nav-signin']} ${marketingClasses('hidden sm:inline-flex')}`}>
              {t.nav.signIn}
            </a>
          )}

          <LinkButton
            noTextWrap
            href={websitePath('/dung-thu')}

            className={marketingClasses('btn-primary hidden whitespace-nowrap px-4 py-2 text-sm sm:inline-flex')}
            intent="primary"
          >
            {t.nav.trial}
          </LinkButton>

          <button
            type="button"
            className={`${controls['header-control']} ${marketingClasses('xl:hidden')}`}
            onClick={() => setOpen((v) => !v)}
            aria-label="Menu"
            aria-expanded={open}
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </nav>

      {open && (
        <div className={marketingClasses('mobile-menu border-t border-line bg-elevated/95 backdrop-blur xl:hidden')}>
          <ul className={marketingClasses('container-page grid gap-1 py-4')}>
            <li>
              <MobileMenuGroup panel="solutions" onNavigate={() => setOpen(false)} />
            </li>
            {t.nav.menu.map((m) => (
              <li key={m.label}>
                <a
                  {...linkProps(m)}
                  onClick={() => setOpen(false)}
                  className={`${controls['nav-link']} ${controls['menu-link']}`}
                >
                  {m.label}
                </a>
              </li>
            ))}
            <li>
              <MobileMenuGroup panel="support" onNavigate={() => setOpen(false)} />
            </li>
            {BROCHURE_NAV_ENABLED && (
              <li>
                <a
                  href={BROCHURE_URL}
                  target="_blank"
                  rel="noopener"
                  onClick={() => setOpen(false)}
                  className={`${controls['nav-link']} ${controls['menu-link']}`}
                >
                  {t.nav.brochure}
                  <ExternalIcon />
                </a>
              </li>
            )}
            {consoleUrl && (
              <li className={marketingClasses('mt-2')}>
                <a
                  href={consoleUrl}
                  onClick={() => setOpen(false)}
                  className={`${controls['nav-signin']} ${controls['menu-signin']}`}
                >
                  {t.nav.signIn}
                </a>
              </li>
            )}
            <li className={marketingClasses('mt-2')}>
              <LinkButton
                noTextWrap
                href={websitePath('/dung-thu')}
                intent="primary"

                onPress={() => setOpen(false)}
                className={marketingClasses('btn-primary w-full px-4 py-2.5 text-sm')}
              >
                {t.nav.trial}
              </LinkButton>
            </li>
          </ul>
        </div>
      )}
    </header>
  );
}

function ExternalIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses('h-3.5 w-3.5')}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path
        d="M14 5h5v5M19 5l-8 8M19 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function MenuIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses('h-5 w-5')}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}
function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={marketingClasses('h-5 w-5')}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
    </svg>
  );
}
