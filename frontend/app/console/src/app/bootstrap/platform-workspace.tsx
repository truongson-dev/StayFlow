import type { ReactElement } from 'react';
import { AdminPermissionsPage } from '@/pages/admin-permissions';
import { AgencyConversationPage } from '@/pages/agency-conversation';
import { AgencyTeamPage } from '@/pages/agency-team';
import { ProviderAccountsPage } from '@/pages/provider-accounts';
import { ProviderClientsPage } from '@/pages/provider-clients';
import { ProviderTicketsPage } from '@/pages/provider-tickets';
import { ProviderTrialRequestsPage } from '@/pages/provider-trial-requests';
import type { WorkspaceScreenContext } from './workspace-screen-context';

/**
 * Agency and Admin screens: support conversation, team, Agency accounts, hotel clients, tickets, trial requests and
 * permissions, each bounded by the platform permission codes. Returns null when `path` is none of them.
 */
export function platformScreen({
  runtime,
  sessionScope,
  identity,
  access,
  path,
  view,
  navigate,
  deps,
  guideMode,
}: WorkspaceScreenContext): ReactElement | null {
  const { platform, permissionCodes } = access;
  return identity.type === 'AGENCY' && path === '/provider/conversation' ? (
    <AgencyConversationPage
      guideMode={guideMode}
      streamClient={runtime.streamClient}
      key={sessionScope}
      {...deps}
      canSend={permissionCodes.includes('admin.communication.send')}
    />
  ) : identity.type === 'AGENCY' && path === '/provider/team' ? (
    <AgencyTeamPage
      {...deps}
      onPermissions={
        permissionCodes.includes('admin.access.read') && permissionCodes.includes('admin.permission.read')
          ? (id) => navigate('/provider/permissions/' + encodeURIComponent('agency:' + id))
          : undefined
      }
    />
  ) : identity.type === 'ADMIN' && path.startsWith('/admin/agencies') ? (
    <ProviderAccountsPage
      {...deps}
      onPermissions={(id) => navigate('/admin/permissions/' + encodeURIComponent('agency:' + id))}
    />
  ) : (identity.type === 'ADMIN' && path.startsWith('/admin/clients')) ||
    (identity.type === 'AGENCY' && path.startsWith('/provider/clients')) ? (
    <ProviderClientsPage
      {...deps}
      view={view}
      onNavigate={navigate}
      readOnly={identity.type === 'ADMIN'}
      basePath={identity.type === 'ADMIN' ? '/admin/clients' : '/provider/clients'}
      canCreate={permissionCodes.includes('admin.client.create')}
      canUpdate={permissionCodes.includes('admin.client.update')}
      canChangeAvailability={identity.type === 'ADMIN' || permissionCodes.includes('admin.client.status')}
    />
  ) : identity.type !== 'OWNER' && (path.startsWith('/provider/tickets') || path.startsWith('/admin/tickets')) ? (
    <ProviderTicketsPage
      {...deps}
      actorType={identity.type}
      actorId={identity.id}
      permissionCodes={permissionCodes}
      view={view}
      onNavigate={navigate}
    />
  ) : identity.type !== 'OWNER' &&
    (path.startsWith('/provider/trial-requests') || path.startsWith('/admin/trial-requests')) ? (
    <ProviderTrialRequestsPage {...deps} actor={{ type: identity.type, id: identity.id, permissionCodes }} />
  ) : platform && (path.startsWith('/admin/permissions') || path.startsWith('/provider/permissions')) ? (
    <AdminPermissionsPage
      {...deps}
      view={view}
      permissionCodes={permissionCodes}
      onNavigate={navigate}
      basePath={identity.type === 'ADMIN' ? '/admin/permissions' : '/provider/permissions'}
    />
  ) : null;
}
