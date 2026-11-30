import { Button, Settings, Spinner, Stack, Text } from '@di/ui';
import { hasPermission } from '@repo/entities/access';
import { isInternalChannel } from '@repo/entities/conversation';
import { WorkShiftPanel } from '../../widgets/work-shift';
import { WorkShiftGate } from '../../widgets/work-shift-gate';
import { StaffGreeting } from '../../widgets/staff-greeting';
import { pickNativeMediaFiles, releaseNativeMediaFiles } from '../../shared/platform';
import { ChannelConversation } from './channel-conversation';
import { voiceOfScreen, withoutChannelScreen } from './channel-screen';
import { PendingNavigation } from './pending-navigation';
import { StaffListScreen } from './staff-screens';
import { TaskDetailScreen } from './task-screens';
import type { WorkspaceView } from './workspace-context';
import { WorkspaceScrollScreens } from './workspace-scroll-screens';

/**
 * The body under the header: the shift-ending wait, the work-shift gate, a pending navigation, then the screens that
 * own their scrolling (channel, staff list, task) and finally the scrolled screens.
 */
export function WorkspaceBody({ view }: { view: WorkspaceView }) {
  const { runtime, client, dependencies, account, access, admission, duty, rights, stack, communication } = view;
  const { identity, grantedAccess, accommodationId } = account;
  const { workspaceReady, workspaceMounted, dutyRejection, dutyCheckStartedAt } = admission;
  const { screen, setScreens, open, back } = stack;
  const { t } = view.text;
  return view.endingShift ? (
    <Stack flex={1} padding={24} paddingHorizontal="$lg" gap={12} alignItems="center" justifyContent="center">
      <Spinner />
      <Text accessibilityLiveRegion="polite">{t('Đang kết thúc ca…')}</Text>
    </Stack>
  ) : identity.isSuccess && grantedAccess.isSuccess && !workspaceMounted && screen.name !== 'settings' ? (
    <WorkShiftGate
      state={
        duty.isError
          ? 'error'
          : duty.isPending || dutyRejection.rejected || (duty.data?.readStartedAt ?? -Infinity) < dutyCheckStartedAt
            ? 'checking'
            : 'off-duty'
      }
      greeting={
        <StaffGreeting
          identity={identity.data}
          onPrimary
          trailing={
            <Button
              intent="ghost"
              iconOnly
              hoverStyle={{ backgroundColor: 'transparent', opacity: 1 }}
              pressStyle={{ backgroundColor: 'transparent', opacity: 1 }}
              accessibilityLabel={t('Cài đặt')}
              disabled={view.navigationBusy}
              onPress={() => open({ name: 'settings' })}
            >
              <Settings size={18} color="$surfaceWhite" />
            </Button>
          }
        />
      }
      onRetry={() => {
        void duty.refetch().then((result) => {
          if (result.isSuccess) dutyRejection.clear();
        });
      }}
      workShiftPanel={
        <WorkShiftPanel
          duty={duty}
          dependencies={{
            ...dependencies,
            client,
            getSessionScope: runtime.getSessionScope,
            now: runtime.sessionStore.now,
          }}
          onEnd={() => undefined}
        />
      }
    />
  ) : workspaceMounted && screen.name === 'opening' ? (
    <PendingNavigation
      resolve={screen.resolve}
      variant={screen.variant}
      onResolved={(destination) =>
        setScreens((previous) => (previous.at(-1) === screen ? [...previous.slice(0, -1), destination] : previous))
      }
    />
  ) : screen.name === 'channel' && view.screenAllowed && identity.data && access && workspaceMounted ? (
    <ChannelConversation
      onSelectChannel={rights.canReadChannels ? view.picker.show : undefined}
      receiveNotifications={identity.data.type === 'STAFF'}
      writesEnabled={workspaceReady}
      key={screen.channel.id}
      targetMessageId={screen.messageId}
      dependencies={{ ...dependencies, channelId: screen.channel.id }}
      staffId={identity.data.id}
      onBack={back}
      onLeft={() => {
        setScreens((previous) => withoutChannelScreen(previous, screen.channel.id));
        view.picker.show();
      }}
      voiceError={communication.restoreError}
      onRetryVoice={communication.retryRestore}
      canSend={hasPermission(access, 'communication.message.send')}
      canEdit={hasPermission(access, 'communication.message.edit')}
      canVoice={rights.canVoice}
      voice={isInternalChannel(screen.channel) ? voiceOfScreen(communication.internal, screen.channel.id) : undefined}
      onPickMedia={pickNativeMediaFiles}
      onReleaseMedia={releaseNativeMediaFiles}
      apiBaseUrl={view.apiBaseUrl}
      imageHeaders={view.imageHeaders}
    />
  ) : workspaceMounted && accommodationId && screen.name === 'staff' && rights.canReadStaff ? (
    <StaffListScreen
      runtime={runtime}
      dependencies={dependencies}
      canCreateStaff={rights.canCreateStaff}
      features={view.features}
      open={open}
    />
  ) : screen.name === 'task' && rights.canReadTasks && identity.data && access && workspaceMounted ? (
    <TaskDetailScreen
      id={screen.id}
      runtime={runtime}
      dependencies={dependencies}
      identity={identity.data}
      access={access}
      canReadRooms={rights.canReadRooms}
      workspaceReady={workspaceReady}
      onNavigationState={stack.onTaskNavigationState}
      apiBaseUrl={view.apiBaseUrl}
      imageHeaders={view.imageHeaders}
    />
  ) : (
    <WorkspaceScrollScreens view={view} />
  );
}
