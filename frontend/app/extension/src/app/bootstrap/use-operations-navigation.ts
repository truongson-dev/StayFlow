import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { MyAccess } from '@repo/entities/access';
import type { useUserOnboarding } from '@repo/features/user-onboarding';
import type { NavigationState } from '@/shared/lib';
import { getDisplayWindow } from '@/shared/platform';
import type { ActivityViewState } from '@/widgets/staff-activity';
import type { OperationTab } from '@/widgets/operations-shell';
import type { ExtensionOnboardingStep } from '../config/onboarding';
import type { OperationsScreen } from './operations-screen';
import { opensAsPopup, type Route } from './operations-route';

/** The page a popup opened over, kept mounted with its scroll and query state. */
export interface PopupView {
  page: ReactNode;
  title: string;
  tab: OperationTab | null;
  depth: number;
  origin: Route;
}

/**
 * The workspace's screen stack: drafts guard every move, some screens open as a dialog over the current page, and
 * the tour moves between read screens only while nothing else is in progress.
 */
export function useOperationsNavigation({
  tabs,
  canBooking,
  canManaged,
  canManual,
  accessRevision,
  workspaceReady,
  sessionScope,
  onboarding,
  tourSteps,
  shiftOpen,
  handoffPending,
  currentScreen,
}: {
  tabs: OperationTab[];
  canBooking: boolean;
  canManaged: boolean;
  canManual: boolean;
  /** The granted access revision; a change drops a popup's cached background page. */
  accessRevision: MyAccess['revision'];
  workspaceReady: boolean;
  sessionScope: string;
  onboarding: ReturnType<typeof useUserOnboarding>;
  tourSteps: ExtensionOnboardingStep[];
  shiftOpen: boolean;
  handoffPending: boolean;
  /** The screen of the render that created the returned actions, read only when a popup opens. */
  currentScreen: () => OperationsScreen;
}) {
  const [routes, setRoutes] = useState<Route[]>([{ name: tabs[0] ?? 'profile' }]);
  const initialTabSet = useRef(false);
  useEffect(() => {
    if (initialTabSet.current) return;
    initialTabSet.current = true;
    if (canManaged || canManual) {
      setRoutes((previous) =>
        previous.length === 1 && (previous[0]?.name === 'profile' || previous[0]?.name === 'booking')
          ? [{ name: 'reservation' }]
          : previous,
      );
    } else if (canBooking)
      setRoutes((previous) =>
        previous.length === 1 && (previous[0]?.name === 'reservation' || previous[0]?.name === 'profile')
          ? [{ name: 'booking' }]
          : previous,
      );
  }, [canBooking, canManaged, canManual]);
  // A popup keeps the actual underlying React page mounted, including its scroll/query state.
  const popup = useRef<PopupView | null>(null);
  useEffect(() => {
    // A cached background element must never retain a previous grant set or duty session.
    const previous = popup.current;
    if (previous) {
      popup.current = null;
      setRoutes((items) => items.slice(0, previous.depth));
    }
  }, [accessRevision, workspaceReady, sessionScope]);
  const activityViews = useRef(new WeakMap<Route, ActivityViewState>());
  const scrollPositions = useRef(new WeakMap<Route, number>());
  const [navigation, setNavigation] = useState<NavigationState>({ dirty: false, pending: false });
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const [viewBack, setViewBack] = useState<(() => void) | null>(null);
  const reportBack = useCallback((handler: (() => void) | null) => setViewBack(() => handler), []);
  const [viewTitle, setViewTitle] = useState<string | null>(null);
  const [popupTitle, setPopupTitle] = useState<string | null>(null);
  const [navigationNotice, setNavigationNotice] = useState(false);
  const route = routes.at(-1)!;
  const popupActive = !!popup.current && routes.length > popup.current.depth;
  const tourSafe = !popupActive && !navigation.dirty && !navigation.pending && !shiftOpen && !leave && !handoffPending;
  const tourDestination =
    onboarding.position !== null && onboarding.position >= 0 ? tourSteps[onboarding.position]?.destination : undefined;
  useEffect(() => {
    if (!tourSafe || !tourDestination || route.name === tourDestination) return;
    // Only navigate to existing read screens. Never open a write form or dismiss an operational draft.
    setRoutes([{ name: tourDestination }]);
  }, [tourSafe, tourDestination, route.name]);
  const reportTitle = popupActive ? setPopupTitle : setViewTitle;
  useEffect(() => setPopupTitle(null), [route]);
  useEffect(() => {
    if (!popupActive) popup.current = null;
  }, [popupActive]);
  useEffect(() => {}, [route]);
  useEffect(() => {
    if (workspaceReady) return;
    setLeave(null);
    setNavigation({ dirty: false, pending: false });
    setViewBack(null);
    setViewTitle(null);
  }, [workspaceReady]);
  const navigate = useCallback(
    (action: () => void) => {
      if (navigation.pending) {
        setNavigationNotice(true);
        return;
      }
      const perform = () => {
        // A deliberate operational destination (including notifications and QR handoffs)
        // takes priority over tour navigation. Keep its chapter available for Settings resume.
        onboarding.pause();
        scrollPositions.current.set(
          route,
          getDisplayWindow().document.getElementById('operations-content')?.scrollTop ?? 0,
        );
        action();
      };
      if (navigation.dirty) {
        setLeave(() => perform);
        return;
      }
      setNavigationNotice(false);
      perform();
    },
    [navigation, route, onboarding.pause],
  );
  const push = (next: Route) => {
    if (JSON.stringify(route) === JSON.stringify(next)) return;
    navigate(() => {
      if (!popup.current && opensAsPopup(route, next)) {
        const { page, title, tab } = currentScreen();
        popup.current = { page, title: viewTitle ?? title, tab, depth: routes.length, origin: route };
      }
      setRoutes((previous) => [...previous, next]);
    });
  };
  const closePopup = () =>
    navigate(() => {
      const depth = popup.current?.depth;
      if (depth !== undefined) setRoutes((previous) => previous.slice(0, depth));
    });
  const root = (name: OperationTab) => {
    if (routes.length !== 1 || route.name !== name) navigate(() => setRoutes([{ name }]));
  };
  return {
    routes,
    setRoutes,
    route,
    popup,
    popupActive,
    activityViews,
    scrollPositions,
    navigation,
    setNavigation,
    leave,
    setLeave,
    viewBack,
    reportBack,
    viewTitle,
    popupTitle,
    reportTitle,
    navigationNotice,
    tourSafe,
    navigate,
    push,
    closePopup,
    root,
  };
}
