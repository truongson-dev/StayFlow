import type { ReactElement } from 'react';
import dynamic from 'next/dynamic';
import { Text, YStack } from '@di/ui';
import { isNativePmsMode } from '@repo/entities/property';
import { OwnerChannelsPage } from '@/pages/owner-channels';
import { OwnerRoomsPage } from '@/pages/owner-rooms';
import { OwnerSettingsPage } from '@/pages/owner-settings';
import { OwnerTicketsPage } from '@/pages/owner-tickets';
import { useConsoleText } from '@/shared/i18n';
import { roomSearchFromPath } from '../config/business-day-navigation';
import { OwnerAssistantWorkspace } from './owner-assistant-workspace';
import { OwnerMembersWorkspace } from './owner-members-workspace';
import type { WorkspaceScreenContext } from './workspace-screen-context';

function WorkflowLoading() {
  const { t } = useConsoleText();
  return (
    <YStack padding={32}>
      <Text>{t('Đang tải…')}</Text>
    </YStack>
  );
}

// The process map brings its graph layout engine; load it on its page only, with the shell still on screen.
const OwnerWorkflowPage = dynamic(() => import('@/pages/owner-workflow').then((module) => module.OwnerWorkflowPage), {
  loading: WorkflowLoading,
});

/**
 * Hotel administration screens of an Owner or manager (assistant, tickets, rooms, members, channels, process map,
 * settings) and a Staff's hotel settings. Returns null when `path` is none of them.
 */
export function ownerWorkspaceScreen({
  runtime,
  sessionScope,
  identity,
  access,
  path,
  view,
  navigate,
  deps,
  can,
  canImportData,
  hotelTimeZone,
  showGuide,
  records,
  roomTypeWorkflow,
}: WorkspaceScreenContext): ReactElement | null {
  const { hotelAdministrator, accommodation, staff, staffHotelId, hotelPermissions } = access;
  return hotelAdministrator && accommodation && path === '/owner/assistant' ? (
    <OwnerAssistantWorkspace
      key={`${sessionScope}:${accommodation.id}`}
      runtime={runtime}
      sessionScope={sessionScope}
      accommodation={accommodation}
      can={can}
    />
  ) : hotelAdministrator && path.startsWith('/owner/tickets') ? (
    <OwnerTicketsPage
      key={accommodation?.id}
      {...deps}
      actorType={identity.type}
      actorId={identity.id}
      accommodationId={accommodation?.id}
      view={view}
      onNavigate={navigate}
    />
  ) : hotelAdministrator && accommodation && path.startsWith('/owner/rooms') ? (
    <OwnerRoomsPage
      can={can}
      native={isNativePmsMode(accommodation)}
      roomTypeWorkflow={roomTypeWorkflow}
      key={accommodation.id}
      {...deps}
      accommodationId={accommodation.id}
      initialSearch={roomSearchFromPath(path)}
    />
  ) : hotelAdministrator && accommodation && path.startsWith('/owner/members') ? (
    <OwnerMembersWorkspace
      can={can}
      key={accommodation.id}
      runtime={runtime}
      sessionScope={sessionScope}
      identity={identity}
      accommodationId={accommodation.id}
      ownerId={accommodation.ownerId}
    />
  ) : hotelAdministrator && accommodation && path.startsWith('/owner/channels') ? (
    <OwnerChannelsPage
      canManage={can('communication.channel.manage')}
      key={accommodation.id}
      client={runtime.client}
      sessionScope={sessionScope}
      accommodationId={accommodation.id}
      timeZone={hotelTimeZone}
    />
  ) : hotelAdministrator && accommodation && path.startsWith('/owner/workflow') ? (
    <OwnerWorkflowPage
      key={accommodation.id}
      client={runtime.client}
      streamClient={runtime.streamClient}
      sessionScope={sessionScope}
      accommodationId={accommodation.id}
      view={view}
      onNavigate={navigate}
      timeZone={hotelTimeZone}
    />
  ) : hotelAdministrator && accommodation && path === '/owner/settings' ? (
    <OwnerSettingsPage
      onShowGuide={showGuide}
      key={accommodation.id}
      {...deps}
      accommodationId={accommodation.id}
      accommodation={accommodation}
      canEditAccommodation={can('property.accommodation.update')}
      canSwitchPms={can('property.accommodation.update')}
      canImportData={canImportData}
      canOpenHold={records.canOpenHold}
      onOpenHold={records.openHold}
      canReadPolicies={can('configuration.business_policy.read')}
      policyRights={{
        create: can('configuration.business_policy.create'),
        update: can('configuration.business_policy.update'),
      }}
    />
  ) : staff && staffHotelId && path === '/hotel/settings' ? (
    <OwnerSettingsPage
      onShowGuide={showGuide}
      {...deps}
      accommodationId={staffHotelId}
      accommodation={accommodation}
      canEditAccommodation={hotelPermissions.includes('property.accommodation.update')}
      canSwitchPms={false}
      canImportData={canImportData}
      canOpenHold={records.canOpenHold}
      onOpenHold={records.openHold}
      canReadPolicies={hotelPermissions.includes('configuration.business_policy.read')}
      policyRights={{
        create: hotelPermissions.includes('configuration.business_policy.create'),
        update: hotelPermissions.includes('configuration.business_policy.update'),
      }}
    />
  ) : null;
}
