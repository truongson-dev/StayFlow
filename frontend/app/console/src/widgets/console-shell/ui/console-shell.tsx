import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type ComponentRef,
} from 'react';
import {
  OnboardingAnchor,
  Text,
  CountBadge,
  Button,
  Tooltip,
  ChevronLeft,
  ChevronRight,
  Building2,
  Settings,
  Users,
  LayoutDashboard,
  Layers,
  Workflow,
  Briefcase,
  MessageSquareText,
  Bot,
  Download,
  Ticket,
  ListChecks,
  Package,
  ClipboardPen,
  Mail,
  ShieldCheck,
  Bell,
  Calendar,
  ChevronDown,
  UserRound,
  PanelLeft,
  CalendarClock,
  Bed,
  SlidersHorizontal,
  Clipboard,
  ChartColumn,
  History,
  X,
} from '@di/ui';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { ResizeDivider } from '@di/ui/resize-divider.web';
import { formatBusinessDayHeader } from '@repo/shared/lib';
import {
  clampNavigationWidth,
  collapsedNavigationWidth,
  defaultNavigationWidth,
  getNavigationWidth,
  isNavigationCollapsed,
  navigationWidthLimits,
  setNavigationWidth,
  subscribeNavigationWidth,
  useMediaQuery,
} from '@/shared/platform';
import { initialsOf, useHotelToday } from '@/shared/lib';
import { BrandMark, LanguageMenu } from '@/shared/ui';
import { useConsoleText } from '@/shared/i18n';
import styles from './console-shell.module.css';

export interface ConsoleNavigationItem {
  label: string;
  path: string;
  group?: string;
  icon:
    | 'plans'
    | 'hotel'
    | 'settings'
    | 'users'
    | 'ticket'
    | 'download'
    | 'workflow'
    | 'tasks'
    | 'channels'
    | 'assistant'
    | 'dashboard'
    | 'bookings'
    | 'reservations'
    | 'pricing'
    | 'reports'
    | 'analytics'
    | 'audit'
    | 'guests'
    | 'finance'
    | 'inventory'
    | 'invoice'
    | 'trial'
    | 'permissions';
  /** Permission code, or codes of which any one suffices, for the item to show; omitted items always show. */
  permission?: string | readonly string[];
  /** Why the item cannot be used for this hotel; a blocked item stays listed but its screen is replaced by this notice. */
  blockedReason?: string;
  /** Shown beside the label as a badge while above zero (unfinished tickets); the caller owns what it counts. */
  count?: number;
}
const icons = {
  plans: Layers,
  hotel: Building2,
  settings: Settings,
  users: Users,
  ticket: Ticket,
  download: Download,
  workflow: Workflow,
  tasks: Briefcase,
  channels: MessageSquareText,
  assistant: Bot,
  dashboard: LayoutDashboard,
  bookings: CalendarClock,
  reservations: Bed,
  pricing: SlidersHorizontal,
  reports: Clipboard,
  analytics: ChartColumn,
  audit: History,
  guests: UserRound,
  finance: ListChecks,
  inventory: Package,
  invoice: ClipboardPen,
  trial: Mail,
  permissions: ShieldCheck,
};

/** Phones keep a drawer; desktop navigation follows the user's saved choice at every width. */
const drawerQuery = '(max-width: 1023px)';

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function ConsoleShell({
  children,
  mode,
  title,
  breadcrumb,
  navigation,
  activePath,
  onNavigate,
  accountLabel,
  hotelName,
  workspaceLabel,
  accountName,
  hotelSelector,
  notifications,
  headerActions,
  updateControl,
  tourTarget,
  timeZone,
  onSignOut,
}: {
  children: ReactNode;
  mode: 'provider' | 'owner';
  title: string;
  breadcrumb?: readonly string[];
  navigation: ConsoleNavigationItem[];
  activePath: string;
  onNavigate: (path: string) => void;
  accountLabel: string;
  hotelName?: string;
  workspaceLabel?: string;
  /** Person's name shown on the account button instead of the workspace role, when known. */
  accountName?: string;
  /** Owner hotel selection control; rendered under the brand in the sidebar. */
  hotelSelector?: ReactNode;
  /** Live inbox control of the signed-in account; without one the bell only says there is nothing new. */
  notifications?: ReactNode;
  /** Compact contextual controls that should not consume a separate content row. */
  headerActions?: ReactNode;
  updateControl?: ReactNode;
  /** Pure presentation: reveal the existing mobile drawer for a highlighted navigation item. */
  tourTarget?: string;
  /** The hotel time zone whose calendar day the header shows; the device zone without a hotel. */
  timeZone?: string;
  onSignOut: () => void;
}) {
  const drawer = useMediaQuery(drawerQuery);
  const savedWidth = useSyncExternalStore(subscribeNavigationWidth, getNavigationWidth, () => defaultNavigationWidth);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const sidebarWidth = dragWidth ?? savedWidth;
  const { t, intl } = useConsoleText();
  // R5-10: today on the hotel calendar in the standard date, "T2 05/10/2026", turning over at the hotel's midnight.
  const today = useHotelToday(timeZone ?? deviceZone());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openNavigationTooltip, setOpenNavigationTooltip] = useState<string | null>(null);
  const openedByTour = useRef(false);
  useEffect(() => {
    if (drawer && tourTarget?.startsWith('console:/')) {
      if (!drawerOpen) {
        openedByTour.current = true;
        setDrawerOpen(true);
      }
    } else if (openedByTour.current) {
      openedByTour.current = false;
      setDrawerOpen(false);
    }
  }, [drawer, tourTarget, drawerOpen]);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<ComponentRef<typeof Button>>(null);
  const collapsed = !drawer && isNavigationCollapsed(sidebarWidth);
  // Route changes close the drawer; the layout switching away from drawer also resets it.
  useEffect(() => setDrawerOpen(false), [activePath, drawer]);
  useEffect(() => {
    if (!drawerOpen || !drawer) return;
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const focusable = () =>
      Array.from(
        sidebar.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select:not(:disabled), [tabindex="0"]'),
      ).filter((element) => element.getClientRects().length > 0 && !element.closest('[inert]'));
    (sidebar.querySelector<HTMLElement>('[aria-current="page"]') ?? focusable()[0])?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        (CSS.supports('selector(:popover-open)') && sidebar.querySelector('[popover]:popover-open'))
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0];
      const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      menuRef.current?.focus();
    };
  }, [drawerOpen, drawer]);

  // Remount page content per section only, so in-section detail navigation keeps its state.
  const section = navigation.find((item) => activePath.startsWith(item.path))?.path ?? activePath;
  const isStayWorkspace = activePath.startsWith('/hotel/reservations');
  const isAssistantWorkspace = activePath === '/owner/assistant';
  const isSettingsWorkspace = activePath === '/owner/settings' || activePath === '/hotel/settings';
  const role = workspaceLabel ?? t(mode === 'owner' ? 'Chủ khách sạn' : 'Đối tác');
  const navigate = (path: string) => {
    setDrawerOpen(false);
    onNavigate(path);
  };
  const dismissed = useRef(false);
  const accountMenu = (trigger: (props: { expanded: boolean; controls: string; onPress: () => void }) => ReactNode) => (
    <span className={styles.menuDivided}>
      <CardActionsMenu
        label={t('Menu tài khoản')}
        width={264}
        header={
          // The person first, then the sign-in e-mail and the role (R6 Low: the menu no longer leads with the e-mail).
          <span className={styles.menuHeader}>
            <b>{accountName ?? role}</b>
            {accountName && <span>{accountLabel}</span>}
            <span>
              {accountName ? role : accountLabel}
              {hotelName ? ` · ${hotelName}` : ''}
            </span>
          </span>
        }
        options={[
          { label: t('Hồ sơ cá nhân'), onSelect: () => navigate('/account') },
          { label: t('Đổi mật khẩu'), onSelect: () => navigate('/account#password') },
          { label: t('Đăng xuất'), destructive: true, separatorBefore: true, onSelect: onSignOut },
        ]}
        trigger={trigger}
      />
    </span>
  );

  const sidebarClass = [
    styles.sidebar,
    collapsed ? styles.collapsed : '',
    dragWidth !== null ? styles.resizing : '',
    drawer ? styles.drawer : '',
    drawer && drawerOpen ? styles.open : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.shell}>
      <button
        type="button"
        aria-hidden={!drawerOpen}
        tabIndex={-1}
        className={`${styles.scrim} ${drawerOpen ? styles.visible : ''}`}
        onClick={() => setDrawerOpen(false)}
      />
      <aside
        ref={sidebarRef}
        id="console-navigation"
        className={sidebarClass}
        style={drawer ? undefined : ({ '--sidebar-width': `${sidebarWidth}px` } as CSSProperties)}
        aria-label={t('Thanh điều hướng')}
        role={drawer ? 'dialog' : undefined}
        aria-modal={drawer && drawerOpen ? true : undefined}
        aria-hidden={drawer && !drawerOpen ? true : undefined}
        inert={drawer && !drawerOpen}
      >
        <div className={styles.sidebarTop}>
          <button
            type="button"
            className={styles.brand}
            aria-label="StayFlow Console"
            onClick={() => {
              if (drawer) setDrawerOpen(false);
              else navigate(navigation.find((item) => !item.blockedReason)?.path ?? activePath);
            }}
          >
            <BrandMark size={44} />
            <span className={styles.brandText}>
              <strong>StayFlow</strong>
              <span>CONSOLE</span>
            </span>
          </button>
          {hotelSelector && (
            <OnboardingAnchor id="console:hotel">
              <div className={styles.hotel}>{hotelSelector}</div>
            </OnboardingAnchor>
          )}
        </div>
        <nav className={styles.nav} aria-label={t('Điều hướng chính')}>
          {Object.entries(
            navigation.reduce<Record<string, ConsoleNavigationItem[]>>((groups, item) => {
              (groups[item.group ?? ''] ??= []).push(item);
              return groups;
            }, {}),
          ).map(([group, items]) => (
            <div
              className={styles.navGroup}
              key={group}
              role={group ? 'group' : undefined}
              aria-label={group ? t(group) : undefined}
            >
              {group && <span className={styles.groupTitle}>{t(group)}</span>}
              {items?.map((item) => {
                const Icon = icons[item.icon];
                const active = activePath.startsWith(item.path);
                const button = (
                  <button
                    key={item.path}
                    type="button"
                    className={styles.item}
                    aria-label={item.count ? t('{0}, còn {1} chưa hoàn thành', item.label, item.count) : item.label}
                    aria-current={active ? 'page' : undefined}
                    onFocusCapture={() => collapsed && setOpenNavigationTooltip(item.path)}
                    onBlurCapture={() => setOpenNavigationTooltip(null)}
                    onClick={() => navigate(item.path)}
                  >
                    <span className={styles.itemIcon}>
                      <Icon size={20} color={active ? '$primary' : '$color'} />
                    </span>
                    <span className={styles.itemLabel}>{item.label}</span>
                    {item.count ? (
                      <span className={styles.itemCount}>
                        <CountBadge count={item.count} />
                      </span>
                    ) : null}
                  </button>
                );
                return (
                  <OnboardingAnchor key={item.path} id={`console:${item.path}`}>
                    {collapsed ? (
                      <Tooltip
                        focus={{ enabled: false }}
                        open={openNavigationTooltip === item.path}
                        onOpenChange={(open) => {
                          setOpenNavigationTooltip((current) =>
                            open ? item.path : current === item.path ? null : current,
                          );
                        }}
                        key={item.path}
                        placement="right"
                        delay={{ open: 150, close: 0 }}
                        offset={6}
                      >
                        <Tooltip.Trigger asChild aria-expanded={undefined}>
                          {button}
                        </Tooltip.Trigger>
                        <Tooltip.Content
                          paddingHorizontal={10}
                          paddingVertical={6}
                          borderRadius={8}
                          borderWidth={1}
                          borderColor="$desktopBorder"
                          boxShadow="0 4px 12px color-mix(in srgb, var(--desktopTextSecondary) 14%, transparent)"
                          backgroundColor="$color"
                        >
                          <Text fontSize={12} fontWeight="600" color="$background">
                            {item.label}
                          </Text>
                        </Tooltip.Content>
                      </Tooltip>
                    ) : (
                      button
                    )}
                  </OnboardingAnchor>
                );
              })}
            </div>
          ))}
        </nav>
        {!drawer && (
          <button
            type="button"
            className={styles.collapseControl}
            aria-label={t(collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng')}
            aria-expanded={!collapsed}
            onClick={() => setNavigationWidth(collapsed ? defaultNavigationWidth : collapsedNavigationWidth)}
          >
            {collapsed ? <ChevronRight size={18} color="$muted" /> : <ChevronLeft size={18} color="$muted" />}
            {!collapsed && <span>{t('Thu gọn')}</span>}
          </button>
        )}
      </aside>
      {!drawer && (
        <div className={styles.resizeHandle}>
          <ResizeDivider
            label={t('Điều chỉnh độ rộng thanh điều hướng')}
            controls="console-navigation"
            value={sidebarWidth}
            min={navigationWidthLimits.min}
            max={navigationWidthLimits.max}
            growsToward="right"
            clamp={clampNavigationWidth}
            onPreview={setDragWidth}
            onCommit={setNavigationWidth}
          />
        </div>
      )}

      <div className={styles.column} inert={drawer && drawerOpen}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            {drawer && (
              <Button
                intent="ghost"
                iconOnly
                ref={menuRef}
                className={styles.iconButton}
                aria-label={drawerOpen ? t('Đóng menu') : t('Mở menu')}
                aria-expanded={drawerOpen}
                onPress={() => setDrawerOpen((value) => !value)}
              >
                {drawerOpen ? <X size={20} /> : <PanelLeft size={20} />}
              </Button>
            )}
            <div className={styles.titleBlock}>
              {breadcrumb && breadcrumb.length > 0 && (
                <nav className={styles.crumbs} aria-label={t('Đường dẫn')}>
                  {breadcrumb.map((crumb, index) => (
                    <span key={`${crumb}-${index}`}>
                      {index > 0 && <span aria-hidden="true">/</span>}
                      {crumb}
                    </span>
                  ))}
                </nav>
              )}
              <h1 className={styles.title}>{title}</h1>
            </div>
          </div>
          <div className={styles.headerRight}>
            <LanguageMenu collapseOnNarrow />
            {updateControl}
            {notifications ?? (
              <CardActionsMenu
                label={t('Thông báo')}
                width={240}
                header={
                  <Text muted fontSize={13}>
                    {t('Chưa có thông báo mới.')}
                  </Text>
                }
                options={[]}
                trigger={({ expanded, controls, onPress }) => (
                  <Button
                    intent="ghost"
                    iconOnly
                    className={styles.iconButton}
                    aria-label={t('Thông báo')}
                    aria-haspopup="menu"
                    aria-expanded={expanded}
                    aria-controls={controls}
                    onPress={onPress}
                  >
                    <Bell size={20} />
                  </Button>
                )}
              />
            )}
            {headerActions}
            <OnboardingAnchor id="console:help">
              {accountMenu(({ expanded, controls, onPress }) => (
                <Button
                  intent="ghost"
                  iconOnly={drawer}
                  className={styles.account}
                  aria-label={t('Menu tài khoản: {0}', accountLabel)}
                  aria-haspopup="menu"
                  aria-expanded={expanded}
                  aria-controls={controls}
                  onPointerDown={() => {
                    // The native popover light-dismisses on pointerdown; remember that so the
                    // following click does not immediately reopen it.
                    if (expanded) dismissed.current = true;
                  }}
                  onPress={() => {
                    if (dismissed.current) {
                      dismissed.current = false;
                      document.getElementById(controls)?.hidePopover?.();
                      return;
                    }
                    onPress();
                  }}
                >
                  <span className={styles.avatar} aria-hidden="true">
                    {accountName ? initialsOf(accountName) : <UserRound size={17} />}
                  </span>
                  <span className={styles.accountLabel}>{accountName ?? role}</span>
                  {!drawer && <ChevronDown size={15} color="$muted" />}
                </Button>
              ))}
            </OnboardingAnchor>
            <span className={styles.date}>
              <Calendar size={16} color="$muted" />
              <span>{formatBusinessDayHeader(today, intl, true)}</span>
            </span>
          </div>
        </header>
        <main
          className={`${styles.main} ${isStayWorkspace || isAssistantWorkspace || isSettingsWorkspace ? styles.workspaceMain : ''}`}
        >
          <div
            key={section}
            className={`${styles.content} ${activePath.startsWith('/hotel/bookings') || isStayWorkspace ? styles.calendarContent : ''} ${isStayWorkspace ? styles.stayContent : ''} ${isAssistantWorkspace ? styles.assistantContent : ''} ${isSettingsWorkspace ? styles.settingsContent : ''}`}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
