import { useState } from 'react';
import {
  Button,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  ToastNotice,
  useApplicationColor,
} from '../../shared/mobile-ui';
import { FormScrollView } from '../../shared/mobile-ui';
import { SelectAccommodationPage } from '../../pages/select-accommodation';
import { HomeScreens } from './home-screens';
import { ProcessScreens } from './process-screens';
import { ReservationScreens } from './reservation-screens';
import { SettingsScreens } from './settings-screens';
import { StaffScreens } from './staff-screens';
import { TaskListScreens } from './task-screens';
import type { WorkspaceView } from './workspace-context';

/** Screens that read in the workspace scroll view; some pages own their scrolling and only fill it. */
const PAGE_OWNED_SCROLL = [
  'tasks',
  'history',
  'notifications',
  'process-maps',
  'inventory',
  'cash-summary',
  'staff-access',
  'scan-checkin',
];

/**
 * The workspace scroll view. Before the account is usable it shows the Owner's hotel picker, the account load failure
 * or its skeleton; a revoked screen shows a notice; otherwise each screen group renders its screen.
 */
export function WorkspaceScrollScreens({ view }: { view: WorkspaceView }) {
  const { runtime, dependencies, account, access, admission, duty, rights, stack, features, inbox, signOuts } = view;
  const { identity, grantedAccess, ownerAccommodations, accommodationId } = account;
  const { workspaceMounted } = admission;
  const { screen, setScreens, scroll, open, back } = stack;
  const { signOut, settingsSignOut } = signOuts;
  const { t, message, errorText } = view.text;
  const homeHeaderSurface = useApplicationColor('operationsActionPressed');
  const homeBodySurface = useApplicationColor('operationsSurfaceSubtleThemed');
  const whiteSurface = useApplicationColor('surfaceWhiteThemed');
  const isWhiteScreen = [
    'staff',
    'staff-detail',
    'staff-access',
    'create-staff',
    'staff-activity',
    'notifications',
    'process-map',
    'process-maps',
    'scan-checkin',
    'reservations',
    'register-reservation',
    'reservation',
  ].includes(screen.name);
  const screenViewportSurface = isWhiteScreen
    ? whiteSurface
    : screen.name === 'settings' || screen.name === 'home'
      ? homeBodySurface
      : undefined;
  const screenContentSurface = isWhiteScreen
    ? whiteSurface
    : screen.name === 'settings' || screen.name === 'home'
      ? homeBodySurface
      : undefined;
  const homeOverscrollBackground = `linear-gradient(180deg, ${homeHeaderSurface} 0%, ${homeHeaderSurface} 50%, ${homeBodySurface} 50%, ${homeBodySurface} 100%)`;
  const pageOwnsScroll =
    PAGE_OWNED_SCROLL.includes(screen.name) || (identity.data?.type === 'OWNER' && !accommodationId);
  // iOS lays out a scroll view's content without a height bound, so `flex: 1` alone lets a page that owns its
  // scrolling grow to its content and its own list can no longer reach the bottom. Pin it to the measured frame.
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  return (
    <FormScrollView
      ref={scroll}
      style={{
        flex: 1,
        minHeight: 0,
        backgroundColor: screenViewportSurface,
        experimental_backgroundImage: screen.name === 'home' ? homeOverscrollBackground : undefined,
      }}
      contentInsetAdjustmentBehavior={screen.name === 'home' ? 'never' : undefined}
      scrollEnabled={!pageOwnsScroll}
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
      contentContainerStyle={
        pageOwnsScroll
          ? viewportHeight === null
            ? { flex: 1, backgroundColor: screenContentSurface }
            : { height: viewportHeight, backgroundColor: screenContentSurface }
          : { flexGrow: 1, backgroundColor: screenContentSurface }
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {identity.data?.type === 'OWNER' && !accommodationId && ownerAccommodations.isSuccess ? (
        <SelectAccommodationPage
          accommodations={account.ownedAccommodations}
          pending={ownerAccommodations.isPending}
          error={ownerAccommodations.error}
          busy={signOut.isPending}
          onSelect={account.setSelectedOwnerAccommodation}
          onRetry={() => void ownerAccommodations.refetch()}
          onSignOut={() => signOut.mutate()}
        />
      ) : (identity.isSuccess && !accommodationId) ||
        (!workspaceMounted && (identity.isError || grantedAccess.isError)) ? (
        <Stack padding={24} paddingHorizontal="$lg" gap={16}>
          <ToastNotice
            tone="error"
            eventKey={identity.error ?? grantedAccess.error}
            action={{
              label: t('Thử lại'),
              onPress: () => {
                void identity.refetch();
                void grantedAccess.refetch();
              },
            }}
          >
            {identity.isError || grantedAccess.isError
              ? errorText(identity.error ?? grantedAccess.error)
              : t('Không xác định được cơ sở làm việc cho tài khoản này.')}
          </ToastNotice>
          {(identity.isError || grantedAccess.isError) && (
            <LoadFailedState
              message={t('Chưa tải được tài khoản.')}
              onRetry={() => {
                void identity.refetch();
                void grantedAccess.refetch();
              }}
            />
          )}

          <Button intent="danger" disabled={signOut.isPending} onPress={() => signOut.mutate()}>
            {t('Đăng xuất')}
          </Button>
        </Stack>
      ) : identity.isPending ||
        grantedAccess.isPending ||
        (identity.data?.type === 'OWNER' && !accommodationId && ownerAccommodations.isPending) ? (
        <Stack padding={24} paddingHorizontal="$lg" gap={16}>
          <LoadingSkeleton variant="detail" accessibilityLabel={t('Đang tải tài khoản')} />
        </Stack>
      ) : !view.screenAllowed ? (
        <ToastNotice tone="error" action={{ label: t('Về trang chủ'), onPress: () => setScreens([{ name: 'home' }]) }}>
          {t('Quyền truy cập đã thay đổi. Bạn không còn quyền mở màn hình này.')}
        </ToastNotice>
      ) : (
        identity.data && (
          <>
            <HomeScreens
              screen={screen}
              runtime={runtime}
              dependencies={dependencies}
              identity={identity.data}
              access={access}
              rights={rights}
              recipientId={inbox.recipientId}
              unreadCount={inbox.unreadNotifications.data?.count ?? 0}
              notifications={inbox.notificationRuntime}
              onOpenNotification={inbox.openInboxNotification}
              updateBanner={view.updates.banner}
              today={view.today}
              foreground={view.foreground}
              duty={duty}
              endShift={view.endShift}
              channelError={view.picker.error}
              errorText={errorText}
              open={open}
              back={back}
            />
            <TaskListScreens
              screen={screen}
              dependencies={dependencies}
              staffId={identity.data.id}
              access={access}
              canReadTasks={rights.canReadTasks}
              canReadRooms={rights.canReadRooms}
              open={open}
            />
            <SettingsScreens
              screen={screen}
              runtime={runtime}
              client={view.client}
              dependencies={dependencies}
              identity={identity.data}
              access={access}
              rights={rights}
              features={features}
              workspaceMounted={workspaceMounted}
              shiftEndsAt={duty.shift?.expectedEndAt}
              updateCard={view.updates.card}
              signingOut={settingsSignOut.isPending}
              signOutError={settingsSignOut.isError ? errorText(settingsSignOut.error) : null}
              scroll={scroll}
              onShowGuide={view.onShowGuide}
              onSupport={workspaceMounted ? view.onSupport : undefined}
              onEndShift={
                workspaceMounted && features && duty.shift
                  ? () => {
                      view.endShift.reset();
                      open({ name: 'end-shift' });
                    }
                  : undefined
              }
              onSignOut={() => settingsSignOut.mutate()}
              open={open}
            />
            <ProcessScreens
              screen={screen}
              dependencies={dependencies}
              canMonitorProcess={rights.canMonitorProcess}
              activityError={view.processActivityError}
              message={message}
              open={open}
            />
            <ReservationScreens
              screen={screen}
              runtime={runtime}
              client={view.client}
              scope={view.scope}
              accommodationId={accommodationId}
              dependencies={dependencies}
              accommodation={view.accommodation}
              rights={rights}
              foreground={view.foreground}
              scroll={scroll}
              open={open}
              setScreens={setScreens}
            />
            <StaffScreens
              screen={screen}
              runtime={runtime}
              dependencies={dependencies}
              identity={identity.data}
              access={access}
              canReadStaff={rights.canReadStaff}
              canCreateStaff={rights.canCreateStaff}
              features={features}
              scroll={scroll}
              open={open}
              setScreens={setScreens}
            />
          </>
        )
      )}
    </FormScrollView>
  );
}
