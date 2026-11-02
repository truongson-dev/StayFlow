import type { ReactElement } from 'react';
import { AppDownloadsPage } from '@/pages/app-downloads';
import { AppUpdatesPage } from '@/pages/app-updates';
import { SubscriptionPricesPage } from '@/pages/subscription-prices';
import { SubscriptionsPage } from '@/pages/subscriptions';
import type { WorkspaceScreenContext } from './workspace-screen-context';

/**
 * StayFlow product screens reached by every persona: app releases (Admin), app downloads and plan subscriptions. Returns
 * null when `path` is none of them.
 */
export function productScreen({
  runtime,
  identity,
  access,
  path,
  deps,
  guideMode,
  searchParams,
  navigate,
}: WorkspaceScreenContext): ReactElement | null {
  const { hotelAdministrator, permissionCodes, accommodation } = access;
  const subscriptionsActor =
    identity.type === 'OWNER' && path === '/owner/subscriptions'
      ? identity.type
      : identity.type === 'AGENCY' && path === '/provider/subscriptions'
        ? identity.type
        : identity.type === 'ADMIN' && path === '/admin/subscriptions'
          ? identity.type
          : undefined;
  return identity.type === 'ADMIN' && path === '/admin/app-updates' ? (
    <AppUpdatesPage client={runtime.client} scope={String(runtime.getScope())} />
  ) : identity.type === 'ADMIN' && path === '/admin/subscription-prices' ? (
    <SubscriptionPricesPage {...deps} />
  ) : (hotelAdministrator && path === '/owner/downloads') ||
    (identity.type === 'ADMIN' && path === '/admin/downloads') ||
    (identity.type === 'AGENCY' && path === '/provider/downloads') ? (
    <AppDownloadsPage />
  ) : subscriptionsActor ? (
    <SubscriptionsPage
      {...deps}
      actorType={subscriptionsActor}
      guideMode={guideMode}
      tab={identity.type === 'OWNER' ? undefined : (searchParams?.get('tab') ?? undefined)}
      requestId={identity.type === 'OWNER' ? undefined : (searchParams?.get('requestId') ?? undefined)}
      onTabChange={(tab) => navigate(`${path}?tab=${encodeURIComponent(tab)}`)}
      canSelect={
        identity.type === 'OWNER' ||
        (identity.type === 'AGENCY'
          ? permissionCodes.includes('admin.client.update') && permissionCodes.includes('admin.client.read')
          : permissionCodes.includes('admin.client.read'))
      }
      canReviewRequests={identity.type !== 'AGENCY' || permissionCodes.includes('admin.subscription.request')}
      accommodationId={accommodation?.id}
      canManageQr={identity.type === 'ADMIN' && permissionCodes.includes('admin.agency.update')}
    />
  ) : null;
}
