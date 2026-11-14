import { onboardingProgressKey, useUserOnboarding } from '@repo/features/user-onboarding';
import type { Identity } from '@repo/entities/session';
import { translateUi } from '@/shared/lib';
import type { OperationTab } from '@/widgets/operations-shell';
import {
  extensionOnboardingReady,
  extensionOnboardingSteps,
  type ExtensionOnboardingStep,
  type ExtensionTourAccess,
} from '../config/onboarding';
import type { PlatformRuntime } from '../providers/platform-runtime';
import type { WorkspaceDependencies } from './operations-screen';

/** The guided tour of the screens this person can open, with its progress kept per person and hotel. */
export function useOperationsTour({
  runtime,
  dependencies: d,
  identity,
  isStaff,
  tabs,
  access,
  requiresShift,
  dutyReady,
}: {
  runtime: PlatformRuntime;
  dependencies: WorkspaceDependencies;
  identity: Identity;
  isStaff: boolean;
  tabs: OperationTab[];
  access: ExtensionTourAccess;
  requiresShift: boolean;
  dutyReady: boolean;
}) {
  const tourSteps = extensionOnboardingSteps(isStaff, tabs, access);
  const onboarding = useUserOnboarding({
    client: d.client,
    sessionScope: d.sessionScope,
    platform: 'EXTENSION',
    enabled: extensionOnboardingReady({
      requiresShift,
      dutyReady,
    }),
    steps: tourSteps,
    ...(runtime.onboardingStorage
      ? {
          progress: {
            storage: runtime.onboardingStorage,
            key: onboardingProgressKey(runtime.onboardingEnvironment, 'EXTENSION', {
              type: identity.type,
              id: identity.id,
              accommodationId: d.accommodationId,
            }),
          },
        }
      : {}),
    getSessionScope: runtime.getSessionScope,
  });
  return { tourSteps, onboarding };
}

/** The tour steps in the interface language, as the onboarding guide shows them. */
export function translatedTourSteps(tourSteps: ExtensionOnboardingStep[]) {
  return tourSteps.map((step) => ({
    ...step,
    title: translateUi(step.title),
    description: translateUi(step.description),
    chapter: step.chapter ? { ...step.chapter, title: translateUi(step.chapter.title) } : undefined,
    example: step.example
      ? {
          rows: step.example.rows.map((row) => ({
            label: translateUi(row.label),
            value: translateUi(row.value),
          })),
          note: step.example.note ? translateUi(step.example.note) : undefined,
        }
      : undefined,
  }));
}
