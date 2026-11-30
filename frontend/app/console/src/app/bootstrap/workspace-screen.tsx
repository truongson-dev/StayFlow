import type { ReactElement } from 'react';
import type { useRouter } from 'next/navigation';
import { AccountSettingsPage } from '@/pages/account-settings';
import { ExternalPmsBlockedDialog } from '@/widgets/external-pms-blocked';
import { blockedExit, type blockedItemAt } from '../config/blocked-route';
import { hotelOperationsScreen } from './hotel-operations-workspace';
import { ownerWorkspaceScreen } from './owner-workspace';
import { platformScreen } from './platform-workspace';
import { productScreen } from './product-workspace';
import type { WorkspaceScreenContext } from './workspace-screen-context';

/**
 * The screen at `path`: nothing behind the plan gate, the account page, the external-PMS notice in place of a screen
 * that PMS replaces, then the first screen group that owns the path.
 */
export function workspaceScreen(
  context: WorkspaceScreenContext & {
    router: ReturnType<typeof useRouter>;
    showGate: boolean;
    blocked: ReturnType<typeof blockedItemAt>;
    /** The address shown before this one, for the notice to step back to. */
    previousPath: string | undefined;
    fallback: string;
    profile: { roleText: string; accountName: string | undefined };
  },
): ReactElement | null {
  const { runtime, sessionScope, identity, access, path, searchParams, hotelTimeZone, showGuide } = context;
  const { router, showGate, blocked, previousPath, fallback, profile } = context;
  const { accessHotelId, accommodation, menu } = access;
  return showGate ? null : path === '/account' ? (
    <AccountSettingsPage
      client={runtime.client}
      onShowGuide={showGuide}
      timeZone={hotelTimeZone}
      tab={searchParams?.get('tab') === 'access' ? 'access' : 'security'}
      onTabChange={(tab) => router.replace(tab === 'access' ? '/account?tab=access' : '/account', { scroll: false })}
      access={
        accessHotelId ? { sessionScope, accommodationId: accessHotelId, owner: identity.type === 'OWNER' } : undefined
      }
      profile={{
        email: identity.email,
        fullName: profile.accountName ?? null,
        phone: identity.phone,
        role: profile.roleText,
        hotelName: accommodation?.name,
        signedInAt: identity.signedInAt,
      }}
      onChanged={() => {
        runtime.sessionStore.getState().clear();
        runtime.queryClient.clear();
      }}
    />
  ) : blocked && accommodation ? (
    <ExternalPmsBlockedDialog
      key={blocked.path}
      reason={blocked.blockedReason!}
      onDismiss={() => {
        const exit = blockedExit(previousPath, menu, fallback);
        if ('back' in exit) router.back();
        else router.replace(exit.replace);
      }}
    />
  ) : (
    (productScreen(context) ??
    platformScreen(context) ??
    ownerWorkspaceScreen(context) ??
    hotelOperationsScreen(context))
  );
}
