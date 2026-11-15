import type { Staff } from '@repo/entities/staff';
import type { Channel } from '@repo/entities/conversation';
import type { Message } from '@repo/shared/i18n';

/** One entry of the workspace navigation stack; the last entry is the screen on display. */
export type Screen =
  | {
      name:
        | 'scan-checkin'
        | 'notifications'
        | 'home'
        | 'history'
        | 'settings'
        | 'reservations'
        | 'register-reservation'
        | 'staff'
        | 'create-staff'
        | 'accommodation'
        | 'configuration'
        | 'business-policy'
        | 'system-flag'
        | 'process-maps'
        | 'inventory'
        | 'end-shift';
    }
  | { name: 'tasks'; tab?: 'waiting' | 'active' }
  | { name: 'cash-summary'; tab?: 'cash' | 'debts' }
  | { name: 'process-map'; processId: string }
  | { name: 'task' | 'reservation'; id: string }
  | { name: 'staff-detail' | 'staff-access' | 'staff-activity'; staff: Staff }
  | { name: 'channel'; channel: Channel; messageId?: string }
  // A literal title is a Message translated at render; a channel or process name stays as stored.
  | {
      name: 'opening';
      title: string | Message;
      variant: 'detail' | 'chat';
      resolve: (signal: AbortSignal) => Promise<Screen>;
    };

/** Screens a navbar tab opens; the header offers no back arrow on them. */
export const TAB_ROOT_SCREENS: ReadonlySet<Screen['name']> = new Set([
  'home',
  'staff',
  'notifications',
  'settings',
  'scan-checkin',
  'tasks',
  'channel',
]);

/** Chat needs the full keyboard viewport; other screens keep their normal bottom navigation. */
export function workspaceNavigationVisible(name: Screen['name'], keyboardVisible: boolean) {
  return name !== 'task' && !(name === 'channel' && keyboardVisible);
}

/** Android must keep flex sizing when its IME closes; height avoidance restores a stale frame after navigation. */
export function workspaceKeyboardAvoidanceBehavior(name: Screen['name'], ios: boolean): 'height' | 'padding' {
  return ios && (name === 'channel' || name === 'task') ? 'height' : 'padding';
}

/** iOS overlays its keyboard; reserve the covered height plus a compact visual gap above it. */
export function workspaceKeyboardContentInset(
  name: Screen['name'],
  keyboardVisible: boolean,
  ios: boolean,
  keyboardHeight: number,
  safeBottom: number,
) {
  if (name !== 'channel' || !keyboardVisible) return 0;
  return ios ? Math.max(8, keyboardHeight - safeBottom + 8) : 8;
}

/** The navbar tab a screen highlights; the management tab counts only for those who see it. */
export function selectedNavigationTab(name: Screen['name'], managementNavigation: boolean) {
  return name === 'notifications'
    ? 'notifications'
    : name === 'settings'
      ? 'settings'
      : name === 'channel'
        ? 'channels'
        : name === 'home'
          ? 'home'
          : managementNavigation &&
              ['staff', 'staff-detail', 'create-staff', 'staff-access', 'staff-activity'].includes(name)
            ? 'management'
            : name === 'scan-checkin'
              ? 'check-in'
              : ['tasks', 'history'].includes(name)
                ? 'tasks'
                : null;
}
