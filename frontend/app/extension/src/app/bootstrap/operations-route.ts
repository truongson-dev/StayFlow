import type { CSSProperties } from 'react';
import type { OperationTab } from '@/widgets/operations-shell';

/** One screen of the operations workspace; the workspace keeps them as a stack. */
export type Route =
  | {
      name:
        | OperationTab
        | 'profile'
        | 'settings'
        | 'pms-sync'
        | 'display-preferences'
        | 'support'
        | 'support-create'
        | 'support-detail'
        | 'hotel'
        | 'hotel-config'
        | 'business-policy'
        | 'system-settings'
        | 'cash-shift'
        | 'notifications';
      id?: string;
      roomId?: string;
      /** Arrival started from the room map: the booking room to check in (with `id`) or the room for a walk-in. */
      bookingRoomId?: string;
    }
  | {
      name: 'task' | 'staff-profile' | 'checkout' | 'stay-detail' | 'managed-checkout';
      id: string;
    }
  | { name: 'walk-in'; roomId?: string }
  | { name: 'check-in'; id: string; bookingRoomId: string }
  /** Guests typed at the desk, without a declaration: a walk-in, or the check-in of one booking room. */
  | { name: 'manual-search'; roomId?: string }
  | { name: 'manual-walk-in'; roomId?: string }
  | { name: 'manual-check-in'; id: string; bookingRoomId: string }
  | { name: 'create-task'; roomId?: string }
  | { name: 'channel'; id: string; messageId?: string };

/** Screens opened from the navigation rail rather than a tab; they offer no back action. */
export function isSidebarRoute(route: Route) {
  return route.name === 'notifications' || route.name === 'settings' || route.name === 'profile';
}

/** Screens that stay usable before the hotel's operational context is read. */
export function worksWithoutHotelContext(route: Route) {
  return ['settings', 'profile', 'display-preferences'].includes(route.name);
}

export function isArrivalRoute(route: Route) {
  return (
    route.name === 'walk-in' ||
    route.name === 'check-in' ||
    route.name === 'manual-walk-in' ||
    route.name === 'manual-check-in'
  );
}

/** A declared arrival returns to the group beneath it without dismissing the popup that owns the group. */
export function returnToArrivalGroup(routes: readonly Route[]) {
  return ['check-in', 'walk-in'].includes(routes.at(-1)?.name ?? '') ? routes.slice(0, -1) : [...routes];
}

export function isCheckoutProgressRoute(route: Route) {
  return route.name === 'checkout' || route.name === 'managed-checkout';
}

/** A task opened from a checkout progress: the room inspection of that checkout. */
export function isCheckoutInspection(route: Route, previous: Route | undefined) {
  return route.name === 'task' && ['checkout', 'managed-checkout'].includes(previous?.name ?? '');
}

/** Whether `next`, opened from `current`, shows as a dialog over the current page instead of replacing it. */
export function opensAsPopup(current: Route, next: Route) {
  const detailAction = current.name === 'task' && ['task', 'create-task', 'booking', 'reservation'].includes(next.name);
  const receiveFromStayList =
    current.name === 'reservation' && !current.id && (next.name === 'booking' || next.name === 'manual-check-in');
  return (
    detailAction ||
    receiveFromStayList ||
    next.name === 'create-task' ||
    next.name === 'managed-checkout' ||
    next.name === 'checkout'
  );
}

export function hidesHeading(route: Route) {
  return (
    isSidebarRoute(route) ||
    route.name === 'reservation' ||
    route.name === 'dispatch' ||
    route.name === 'notifications' ||
    route.name === 'staff'
  );
}

/** The navigation rail action the screen belongs to. */
export function activeRailAction(route: Route, actorId: string) {
  return route.name === 'notifications'
    ? 'notifications'
    : route.name === 'settings'
      ? 'settings'
      : route.name === 'profile' || (route.name === 'staff-profile' && route.id === actorId)
        ? 'profile'
        : undefined;
}

/** Screens that scroll inside their own regions instead of the shell content. */
export function containsContent(route: Route) {
  return (
    route.name === 'dispatch' ||
    route.name === 'notifications' ||
    route.name === 'reservation' ||
    route.name === 'checkout' ||
    route.name === 'managed-checkout' ||
    route.name === 'stay-detail' ||
    route.name === 'support-detail'
  );
}

export function usesCompactLayout(route: Route) {
  return (
    route.name === 'support' ||
    route.name === 'support-create' ||
    route.name === 'support-detail' ||
    route.name === 'settings' ||
    route.name === 'display-preferences' ||
    route.name === 'hotel' ||
    route.name === 'hotel-config' ||
    route.name === 'business-policy' ||
    route.name === 'system-settings' ||
    route.name === 'profile' ||
    route.name === 'staff-profile' ||
    route.name === 'booking' ||
    route.name === 'check-in' ||
    route.name === 'manual-check-in' ||
    route.name === 'checkout' ||
    route.name === 'managed-checkout' ||
    route.name === 'stay-detail' ||
    route.name === 'cash-shift'
  );
}

/** Remounts the screen section whenever the screen or the record it shows changes. */
export function routeSectionKey(route: Route) {
  return `${route.name}:${'id' in route ? (route.id ?? '') : ''}:${'roomId' in route ? (route.roomId ?? '') : ''}`;
}

export function routeSectionStyle(route: Route): CSSProperties {
  const supportConversation = route.name === 'support-detail';
  return {
    display: 'flex',
    flexDirection: 'column',
    flexGrow:
      route.name === 'staff' ||
      route.name === 'dispatch' ||
      route.name === 'notifications' ||
      route.name === 'checkout' ||
      route.name === 'managed-checkout' ||
      route.name === 'stay-detail' ||
      supportConversation ||
      route.name === 'task' ||
      route.name === 'create-task' ||
      route.name === 'profile' ||
      route.name === 'hotel-config' ||
      route.name === 'hotel' ||
      route.name === 'business-policy' ||
      route.name === 'system-settings' ||
      route.name === 'settings' ||
      route.name === 'display-preferences' ||
      route.name === 'reservation'
        ? 1
        : undefined,
    flexShrink:
      route.name === 'dispatch' ||
      route.name === 'notifications' ||
      route.name === 'reservation' ||
      route.name === 'checkout' ||
      route.name === 'managed-checkout' ||
      route.name === 'stay-detail' ||
      supportConversation
        ? 1
        : route.name === 'task' ||
            route.name === 'create-task' ||
            route.name === 'profile' ||
            route.name === 'hotel-config' ||
            route.name === 'hotel' ||
            route.name === 'business-policy' ||
            route.name === 'system-settings' ||
            route.name === 'settings' ||
            route.name === 'display-preferences'
          ? 0
          : undefined,
    gap: 12,
    minWidth: 0,
    minHeight:
      route.name === 'dispatch' ||
      route.name === 'notifications' ||
      route.name === 'reservation' ||
      route.name === 'checkout' ||
      route.name === 'managed-checkout' ||
      route.name === 'stay-detail' ||
      supportConversation
        ? 0
        : undefined,
    overflow:
      route.name === 'dispatch' ||
      route.name === 'notifications' ||
      route.name === 'reservation' ||
      route.name === 'checkout' ||
      route.name === 'managed-checkout' ||
      route.name === 'stay-detail' ||
      supportConversation
        ? 'hidden'
        : undefined,
  };
}
