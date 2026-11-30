import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { ScrollView } from 'react-native';
import { hasPermission, isTaskDispatcher, type MyAccess } from '@repo/entities/access';
import type { Identity } from '@repo/entities/session';
import { takesTasks } from '@repo/entities/task';
import { onboardingProgressKey, useUserOnboarding } from '@repo/features/user-onboarding';
import type { HttpClient } from '@repo/shared/api';
import { mobileOnboardingSteps } from '../config/onboarding';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceText } from './workspace-context';
import type { WorkspaceRights } from './workspace-rights';
import type { Screen } from './workspace-screen';

/**
 * The first-use guide. Its steps follow what the role can do; it shows only on a quiet read screen and returns the
 * stack to where the tour began once it ends.
 */
export function useWorkspaceOnboarding({
  runtime,
  client,
  scope,
  identity,
  accommodationId,
  rights,
  access,
  grantedAccess,
  accommodationLoaded,
  hasInbox,
  t,
  gated,
  workspaceReady,
  workspaceReadyRef,
  foreground,
  screen,
  screens,
  setScreens,
  scroll,
  taskNavigation,
  channelPickerOpen,
  navigationBusy,
  supportOpen,
  communicationBusy,
  voice,
  shiftEndingOpen,
  guestQrShown,
}: {
  runtime: Pick<PlatformRuntime, 'onboardingStorage' | 'onboardingEnvironment' | 'getSessionScope'>;
  client: HttpClient;
  scope: string;
  identity: Identity | undefined;
  accommodationId: string;
  rights: WorkspaceRights;
  access: MyAccess | undefined;
  grantedAccess: MyAccess | undefined;
  accommodationLoaded: boolean;
  hasInbox: boolean;
  t: WorkspaceText['t'];
  gated: boolean;
  workspaceReady: boolean;
  workspaceReadyRef: RefObject<boolean>;
  foreground: boolean;
  screen: Screen;
  screens: Screen[];
  setScreens: Dispatch<SetStateAction<Screen[]>>;
  scroll: RefObject<ScrollView | null>;
  taskNavigation: RefObject<{ busy: boolean; dirty: boolean }>;
  channelPickerOpen: boolean;
  navigationBusy: boolean;
  supportOpen: boolean;
  communicationBusy: boolean;
  voice: { transmitting: boolean; starting: boolean; connecting: boolean };
  shiftEndingOpen: boolean;
  guestQrShown: boolean;
}) {
  const steps = mobileOnboardingSteps({
    management: rights.managementNavigation,
    tasks: rights.canReadTasks,
    checkIn: rights.canScanCheckin,
    notifications: hasInbox,
    voice: rights.canReadChannels,
    canTalk: rights.canVoice,
    staff: identity?.type === 'STAFF',
    // The guide teaches what the role can do, not whether a task happens to be waiting right now.
    canClaim:
      identity?.type === 'STAFF' && hasPermission(access, 'task.task.claim') && takesTasks(access?.roleCodes ?? []),
    canComplete: identity?.type === 'STAFF' && hasPermission(access, 'task.task.complete'),
    canAssign: isTaskDispatcher(access),
  }).map((step) => ({
    ...step,
    title: t(step.title),
    description: t(step.description),
    chapter: step.chapter ? { ...step.chapter, title: t(step.chapter.title) } : undefined,
    example: step.example
      ? {
          rows: step.example.rows.map((row) => ({ label: t(row.label), value: t(row.value) })),
          ...(step.example.note ? { note: t(step.example.note) } : {}),
        }
      : undefined,
  }));
  const onboarding = useUserOnboarding({
    client,
    sessionScope: scope,
    platform: 'MOBILE',
    steps,
    ...(runtime.onboardingStorage && identity
      ? {
          progress: {
            storage: runtime.onboardingStorage,
            key: onboardingProgressKey(runtime.onboardingEnvironment, 'MOBILE', { ...identity, accommodationId }),
          },
        }
      : {}),
    enabled:
      workspaceReady &&
      Boolean(identity) &&
      (!hasPermission(grantedAccess, 'property.accommodation.read') || accommodationLoaded),
    getSessionScope: runtime.getSessionScope,
  });
  // Tour navigation only visits read screens. Operational dialogs and drafts always take priority.
  const origin = useRef<Screen[] | null>(null);
  const destination = useRef<Screen['name'] | null>(null);
  const safe =
    !gated &&
    workspaceReady &&
    foreground &&
    (screen.name === 'home' || onboarding.replaying || origin.current !== null) &&
    ['home', 'tasks', 'staff', 'notifications', 'settings'].includes(screen.name) &&
    !channelPickerOpen &&
    !navigationBusy &&
    !supportOpen &&
    !communicationBusy &&
    !voice.transmitting &&
    !voice.starting &&
    !voice.connecting &&
    !taskNavigation.current.busy &&
    !taskNavigation.current.dirty &&
    !shiftEndingOpen &&
    !guestQrShown;
  const stepScreen =
    onboarding.position !== null && onboarding.position >= 0 ? steps[onboarding.position]?.screen : undefined;
  useEffect(() => {
    if (onboarding.position === null) {
      const tourOrigin = origin.current;
      origin.current = null;
      const tourDestination = destination.current;
      destination.current = null;
      // A notification or operational navigation may have taken ownership while the tour was hidden.
      if (
        tourOrigin &&
        workspaceReadyRef.current &&
        screen.name === tourDestination &&
        !taskNavigation.current.busy &&
        !taskNavigation.current.dirty
      )
        setScreens(tourOrigin);
      return;
    }
    if (!safe) return;
    if (!origin.current) origin.current = screens;
    destination.current = stepScreen ?? screen.name;
    if (stepScreen && screen.name !== stepScreen) {
      setScreens(stepScreen === 'home' ? [{ name: 'home' }] : [{ name: 'home' }, { name: stepScreen }]);
      scroll.current?.scrollTo({ y: 0, animated: false });
    }
  }, [onboarding.position, stepScreen, safe, screen.name, screens]);
  return { onboarding, steps, safe };
}
