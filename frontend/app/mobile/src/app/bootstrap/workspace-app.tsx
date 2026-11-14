import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, StatusBar } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { OnboardingGuide, Stack, ToastNotice, useApplicationColor } from '../../shared/mobile-ui';
import { ScrollBottomInsetProvider } from '../../shared/mobile-ui';
import { accessDuringWorkShift } from '@repo/entities/access';
import { isInternalChannel } from '@repo/entities/conversation';
import { accommodationQueryOptions, accommodationTimeZone } from '@repo/entities/property';
import { staffKeys, useCurrentWorkShift } from '@repo/entities/staff';
import { taskCollectionQueryOptions } from '@repo/entities/task';
import { zonedDate } from '@repo/shared/lib';
import { MobileHeaderActionsProvider } from '../../widgets/mobile-header';
import { HotelTimeZoneProvider, useAppForeground, useKeyboardLayout, useMobileText } from '../../shared/lib';
import { useAppRuntime } from '../providers';
import { voiceOfActiveChannelScreen } from './channel-screen';
import { ChannelPickerDrawer } from './channel-picker-drawer';
import { useAppUpdateSurfaces } from './use-app-update-surfaces';
import { useChannelPicker } from './use-channel-picker';
import { useCommunication } from './use-communication';
import { useEndShift } from './use-end-shift';
import { useGuestQrHandOver } from './use-guest-qr-hand-over';
import { useNavbarVoice } from './use-navbar-voice';
import { useProcessActivity } from './use-process-activity';
import { useHardwareBack, useScreenScrollReset, useScreenStack } from './use-screen-stack';
import { useSessionRefresh } from './use-session-refresh';
import { useShiftEnding } from './use-shift-ending';
import { useSubscriptionGate } from './use-subscription-gate';
import { useWorkspaceAccount } from './use-workspace-account';
import { useWorkspaceAdmissionSync } from './use-workspace-admission-sync';
import { useWorkspaceDutyAdmission } from './use-workspace-duty';
import { useWorkspaceFeatures, type WorkspaceFeatures } from './use-workspace-features';
import { useWorkspaceInbox } from './use-workspace-inbox';
import { useWorkspaceOnboarding } from './use-workspace-onboarding';
import { useWorkspaceSession } from './use-workspace-session';
import { useWorkspaceSignOut } from './use-workspace-sign-out';
import { WorkspaceBody } from './workspace-body';
import type { WorkspaceDependencies, WorkspaceText, WorkspaceView } from './workspace-context';
import { WorkspaceHeader } from './workspace-header';
import { WorkspaceNavigation } from './workspace-navigation';
import { WorkspaceOverlays } from './workspace-overlays';
import { isScreenAllowed, workspaceRights } from './workspace-rights';
import { WorkspaceSubscriptionGate } from './workspace-subscription-gate';
import {
  workspaceKeyboardAvoidanceBehavior,
  workspaceKeyboardContentInset,
  workspaceNavigationVisible,
} from './workspace-screen';

/** App owns navigation/session wiring; each page consumes lower-layer contracts only. */
export function WorkspaceApp() {
  return (
    <MobileHeaderActionsProvider>
      <WorkspaceContent />
    </MobileHeaderActionsProvider>
  );
}

/** Wires the session, admission, navigation and inbox coordination to the workspace chrome and its screens. */
function WorkspaceContent() {
  const runtime = useAppRuntime();
  const homeHeaderColor = useApplicationColor('operationsActionPressed');
  const primaryHeaderColor = useApplicationColor('desktopAccentStrong');
  const rootBackground = useApplicationColor('surfaceWhiteThemed');
  const { bottom: safeBottom } = useSafeAreaInsets();
  const updates = useAppUpdateSurfaces(runtime.updates);
  const { visible: keyboardVisible, inset: keyboardInset } = useKeyboardLayout();
  const { t, message, errorText } = useMobileText();
  const text: WorkspaceText = { t, message, errorText };
  const { session, transition, imageHeaders, apiBaseUrl, scope, client } = useWorkspaceSession(runtime);
  const picker = useChannelPicker();
  const [talkUnavailableNotice, setTalkUnavailableNotice] = useState<object | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const foreground = useAppForeground();
  const [endingShift, setEndingShift] = useState(false);
  const [features, setFeatures] = useState<WorkspaceFeatures | null>(null);
  const account = useWorkspaceAccount({ client, scope, signedIn: Boolean(session), transition, foreground });
  const { identity, grantedAccess, accommodationId } = account;
  const { gate, staffPlanLocked, choosePlan } = useSubscriptionGate({
    actorType: identity.data?.type,
    access: grantedAccess.data,
    accommodationId,
  });
  const duty = useCurrentWorkShift({
    client,
    sessionScope: scope,
    accommodationId,
    now: runtime.sessionStore.now,
    enabled: identity.data?.type === 'STAFF' && Boolean(accommodationId) && transition === null && !staffPlanLocked,
    foreground,
    readTimeoutMs: 5000,
    retryIntervalMs: 3000,
  });
  const requiresShift = identity.data?.type === 'STAFF';
  const admission = useWorkspaceDutyAdmission({
    runtime,
    scope,
    accommodationId,
    requiresShift,
    endingShift,
    duty,
    identity,
    access: grantedAccess,
  });
  const { workspaceReady, workspaceMounted, workspaceReadyRef, workspaceMountedRef, isWorkspaceReady } = admission;
  const { canRequest, verifyCommunicationAccess, dutyRejection } = admission;
  const [businessClient] = useState(() => runtime.createScopedClient(scope, canRequest));
  const stack = useScreenStack({ runtime, scope, workspaceMountedRef, t });
  const { screens, screen, setScreens, back } = stack;
  const channelUsesMeasuredKeyboardInset = Platform.OS === 'ios' && screen.name === 'channel';
  const keyboardContentInset = workspaceKeyboardContentInset(
    screen.name,
    keyboardVisible,
    Platform.OS === 'ios',
    keyboardInset,
    safeBottom,
  );
  const communication = useCommunication(
    runtime,
    scope,
    workspaceMounted,
    verifyCommunicationAccess,
    isWorkspaceReady,
    screen.name === 'channel' && isInternalChannel(screen.channel) ? screen.channel : null,
    { accommodationId, voiceOnDuty: !requiresShift || duty.onDuty, onDutyRejected: dutyRejection.reject },
  );
  const access = workspaceMounted
    ? accessDuringWorkShift(grantedAccess.data, !requiresShift || workspaceMounted)
    : undefined;
  const accommodation = useQuery({
    ...accommodationQueryOptions(businessClient, scope, accommodationId),
    enabled:
      workspaceMounted &&
      Boolean(accommodationId) &&
      Boolean(grantedAccess.data?.permissionCodes.includes('property.accommodation.read')),
  });
  const operations = features?.operations ?? null;
  const signOuts = useWorkspaceSignOut({ runtime, scope, operations, shiftOpen: Boolean(duty.shift) });
  const { signOut, settingsSignOut } = signOuts;
  const endShift = useEndShift({
    runtime,
    scope,
    accommodationId,
    operations,
    setEndingShift,
    onEnded: () => setScreens([{ name: 'home' }]),
  });
  const dependencies: WorkspaceDependencies = {
    client: businessClient,
    queryClient: runtime.queryClient,
    sessionScope: scope,
    accommodationId,
    multipart: runtime.multipart,
  };
  const inbox = useWorkspaceInbox({
    runtime,
    scope,
    accommodationId,
    client,
    businessClient,
    dependencies,
    identity: identity.data,
    featuresReady: features !== null,
    apiBaseUrl,
    workspaceReady,
    workspaceMounted,
    workspaceReadyRef,
    workspaceMountedRef,
    isWorkspaceReady,
    staffPlanLocked,
    onDutyRejected: dutyRejection.reject,
    openChannel: communication.open,
    open: stack.open,
    onShiftReminder: () => shiftEnding.reopen(),
    onGuestQr: () => guestQr.reopen(),
  });
  const { recipientId } = inbox;
  useWorkspaceAdmissionSync({
    runtime,
    scope,
    accommodationId,
    workspaceReady,
    workspaceMounted,
    endingShift,
    pendingNotification: inbox.pendingNotification,
    openNotificationTarget: inbox.openNotificationTarget,
    closeOverlays: () => {
      picker.setOpen(false);
      setSupportOpen(false);
      picker.setError(null);
    },
    setScreens,
  });
  const closeTaskChat = communication.closeTask;
  useEffect(() => {
    if (screen.name !== 'channel' || isInternalChannel(screen.channel)) void closeTaskChat().catch(runtime.reportError);
  }, [screen, closeTaskChat, runtime]);
  useWorkspaceFeatures({ runtime, scope, accommodationId, canRequest, onConnect: setFeatures });
  useScreenScrollReset(screen, stack.scroll);
  useHardwareBack({
    signOutPending: signOut.isPending,
    settingsSignOutPending: settingsSignOut.isPending,
    endShiftPending: endShift.isPending,
    channelPickerOpen: picker.open,
    closeChannelPicker: () => picker.setOpen(false),
    depth: screens.length,
    back,
  });
  const sessionError = useSessionRefresh({ runtime, scope, accommodationId, workspaceReadyRef });
  const rights = workspaceRights(access, accommodation.data, identity.data?.type);
  // Keep task collections fresh for the home preview and task screens.
  const taskCollection = useQuery({
    ...taskCollectionQueryOptions(dependencies),
    enabled: workspaceMounted && rights.canReadTasks && foreground,
    refetchInterval: foreground ? 5000 : false,
    refetchIntervalInBackground: false,
  });
  const shiftEnding = useShiftEnding({
    runtime,
    dependencies,
    staffId: identity.data?.type === 'STAFF' ? identity.data.id : null,
    shiftEnd: duty.shift?.expectedEndAt ?? null,
    shiftRemainingMs: duty.getRemainingMs,
    refreshShift: () => runtime.queryClient.invalidateQueries({ queryKey: staffKeys.myShift(scope, accommodationId) }),
    tasks: taskCollection.data,
    foreground,
    extend: features ? features.operations.extendWorkShift : null,
  });
  const guestQr = useGuestQrHandOver({
    dependencies,
    enabled: workspaceReady && identity.data?.type === 'STAFF' && recipientId !== null && rights.canGenerateQr,
    foreground,
  });
  // Today's cash is the hotel's business day, so it waits for the hotel time zone.
  const today = accommodation.data ? zonedDate(Date.now(), accommodation.data.timeZone) : null;
  const processActivity = useProcessActivity({
    runtime,
    client: businessClient,
    scope,
    accommodationId,
    processId: screen.name === 'process-map' ? screen.processId : null,
    baseUrl: apiBaseUrl,
    enabled: workspaceMounted && rights.canMonitorProcess,
    isWorkspaceReady: () => workspaceMountedRef.current,
    onDutyRejected: dutyRejection.reject,
  });
  const navigationBusy = endingShift || signOut.isPending || settingsSignOut.isPending || endShift.isPending;
  const navigationOverlap =
    workspaceMounted && rights.canReadChannels && workspaceNavigationVisible(screen.name, keyboardVisible) ? 24 : 0;
  const activeChannelVoice = voiceOfActiveChannelScreen(communication.internal, screen);
  const navbarVoice = useNavbarVoice(
    activeChannelVoice,
    workspaceReady &&
      screen.name === 'channel' &&
      rights.canVoice &&
      rights.canReadChannels &&
      !navigationBusy &&
      !communication.busy &&
      !supportOpen,
    screen,
    isWorkspaceReady,
  );
  const screenAllowed = isScreenAllowed(screen, rights, {
    access,
    identityId: identity.data?.id,
    hasInbox: recipientId !== null,
    hasToday: today !== null,
  });
  const {
    onboarding,
    steps: onboardingSteps,
    safe: onboardingSafe,
  } = useWorkspaceOnboarding({
    runtime,
    client,
    scope,
    identity: identity.data,
    accommodationId,
    rights,
    access,
    grantedAccess: grantedAccess.data,
    accommodationLoaded: accommodation.isSuccess,
    hasInbox: Boolean(recipientId),
    t,
    gated: Boolean(gate),
    workspaceReady,
    workspaceReadyRef,
    foreground,
    screen,
    screens,
    setScreens,
    scroll: stack.scroll,
    taskNavigation: stack.taskNavigation,
    channelPickerOpen: picker.open,
    navigationBusy,
    supportOpen,
    communicationBusy: communication.busy,
    voice: navbarVoice,
    shiftEndingOpen: shiftEnding.open,
    guestQrShown: Boolean(guestQr.current),
  });
  const view: WorkspaceView = {
    runtime,
    scope,
    client,
    dependencies,
    apiBaseUrl,
    imageHeaders,
    account,
    access,
    accommodation: accommodation.data,
    admission,
    duty,
    endingShift,
    stack,
    rights,
    screenAllowed,
    features,
    communication,
    picker,
    inbox,
    signOuts,
    endShift,
    updates,
    processActivityError: processActivity.error,
    today,
    foreground,
    navigationBusy,
    onShowGuide: () => onboarding.replay(),
    onSupport: () => setSupportOpen(true),
    text,
  };
  const coloredHomeHeader = Boolean(
    screen.name === 'home' &&
    workspaceMounted &&
    screenAllowed &&
    accommodationId &&
    identity.data &&
    !endingShift &&
    !gate,
  );
  const coloredShiftHeader = Boolean(
    !endingShift &&
    !gate &&
    identity.isSuccess &&
    grantedAccess.isSuccess &&
    !workspaceMounted &&
    screen.name !== 'settings' &&
    !duty.isError &&
    !duty.isPending &&
    !dutyRejection.rejected &&
    (duty.data?.readStartedAt ?? -Infinity) >= admission.dutyCheckStartedAt,
  );
  const coloredScreenHeader = Boolean(
    (screen.name === 'staff' || screen.name === 'notifications' || screen.name === 'tasks') &&
    workspaceMounted &&
    !endingShift &&
    !gate,
  );
  const coloredTopHeader = coloredHomeHeader || coloredShiftHeader || coloredScreenHeader;
  const topInsetBackground = coloredScreenHeader
    ? primaryHeaderColor
    : coloredTopHeader
      ? homeHeaderColor
      : rootBackground;
  return (
    // Every date below reads the hotel's wall clock; the zone falls back to the backend default before it loads.
    <HotelTimeZoneProvider value={accommodationTimeZone(accommodation.data)}>
      {gate && (
        <WorkspaceSubscriptionGate
          gate={gate}
          choosePlan={choosePlan}
          settingsSignOut={settingsSignOut}
          identity={identity.data}
          ownedAccommodations={account.ownedAccommodations}
          onSwitchAccommodation={() => account.setSelectedOwnerAccommodation('')}
          text={text}
        />
      )}

      <Stack flex={1} backgroundColor={coloredTopHeader ? topInsetBackground : '$background'}>
        {coloredTopHeader && <StatusBar barStyle="light-content" backgroundColor={topInsetBackground} />}
        {/* Home, shift selector and themed screens (staff, notifications) colour the top inset; the bottom keeps the app background. */}
        <SafeAreaView edges={['top']} style={{ backgroundColor: topInsetBackground }} />
        <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: rootBackground }}>
          <Stack
            flex={1}
            width="100%"
            maxWidth={960}
            alignSelf="center"
            backgroundColor={
              screen.name === 'settings' || screen.name === 'home'
                ? '$operationsSurfaceSubtleThemed'
                : '$surfaceWhiteThemed'
            }
            $theme-dark={{ backgroundColor: '$background' }}
          >
            <WorkspaceHeader
              screen={screen}
              depth={screens.length}
              busy={navigationBusy}
              canReadCash={rights.canReadCash}
              canReadDebts={rights.canReadDebts}
              returnToShiftSelection={Boolean(requiresShift && !workspaceMounted && !duty.onDuty)}
              text={text}
              onBack={back}
            />
            {!endingShift && sessionError && (
              <ToastNotice tone="error" eventKey={sessionError}>
                {message(sessionError)}
              </ToastNotice>
            )}
            {/* Keep the navbar outside this measured frame so hiding it cannot push the chat composer under iOS IME. */}
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={workspaceKeyboardAvoidanceBehavior(screen.name, Platform.OS === 'ios')}
              enabled={!channelUsesMeasuredKeyboardInset && (Platform.OS !== 'android' || keyboardVisible)}
            >
              <Stack
                flex={1}
                minHeight={0}
                overflow="hidden"
                paddingBottom={
                  screen.name === 'channel' ? (keyboardVisible ? keyboardContentInset : navigationOverlap) : 0
                }
              >
                <ScrollBottomInsetProvider value={navigationOverlap}>
                  <WorkspaceBody view={view} />
                </ScrollBottomInsetProvider>
              </Stack>
            </KeyboardAvoidingView>
            {workspaceMounted && navbarVoice.error ? (
              <ToastNotice tone="error" eventKey={navbarVoice.error}>
                {errorText(navbarVoice.error)}
              </ToastNotice>
            ) : null}
            {workspaceMounted && talkUnavailableNotice ? (
              <ToastNotice tone="info" duration={2400} eventKey={talkUnavailableNotice}>
                {t('Vào kênh bộ đàm và chờ kết nối trước khi nói.')}
              </ToastNotice>
            ) : null}
            {workspaceMounted && rights.canReadChannels && picker.open && (
              <ChannelPickerDrawer
                picker={picker}
                dependencies={dependencies}
                communication={communication}
                workspaceReadyRef={workspaceReadyRef}
                open={stack.open}
              />
            )}
            <WorkspaceNavigation
              workspaceMounted={workspaceMounted}
              screen={screen}
              keyboardVisible={keyboardVisible}
              channelPickerOpen={picker.open}
              updateAvailable={updates.available}
              busy={navigationBusy}
              voice={navbarVoice}
              onTalkUnavailable={() => setTalkUnavailableNotice({})}
              rights={rights}
              recipientId={recipientId}
              unreadCount={inbox.unreadNotifications.data?.count}
              closeChannelPicker={() => picker.setOpen(false)}
              toggleChannelPicker={picker.toggle}
              setScreens={setScreens}
              open={stack.open}
            />
            <OnboardingGuide
              position={onboardingSafe ? onboarding.position : null}
              steps={onboardingSteps}
              onNext={onboarding.next}
              onBack={onboarding.back}
              onSkip={onboarding.skip}
              onComplete={onboarding.complete}
              onPause={onboarding.pause}
              onSelectStep={onboarding.jump}
              onResume={onboarding.resume}
              resumePosition={onboarding.resumePosition}
            />
            {onboarding.saveFailed && (
              <ToastNotice
                tone="error"
                eventKey={onboarding.saveError}
                action={{ label: t('Thử lại'), onPress: onboarding.retrySave }}
              >
                {t('Chưa lưu được trạng thái hướng dẫn.')}
              </ToastNotice>
            )}
          </Stack>
          <WorkspaceOverlays
            runtime={runtime}
            dependencies={dependencies}
            identity={identity.data}
            apiBaseUrl={apiBaseUrl}
            imageHeaders={imageHeaders}
            gated={Boolean(gate)}
            workspaceReady={workspaceReady}
            workspaceMounted={workspaceMounted}
            foreground={foreground}
            supportOpen={supportOpen}
            onCloseSupport={() => setSupportOpen(false)}
            shiftEnding={shiftEnding}
            updateSheet={updates.sheet}
            guestQr={guestQr}
          />
        </SafeAreaView>
      </Stack>
    </HotelTimeZoneProvider>
  );
}
