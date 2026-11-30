import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { agencyWorkspaceQueryOptions } from '@repo/entities/agency';
import type { Identity } from '@repo/entities/session';
import type { Translate } from '@repo/shared/i18n';
import { onboardingProgressKey, useUserOnboarding } from '@repo/features/user-onboarding';
import { consoleOnboardingSteps } from '../config/onboarding';
import type { ConsoleRuntime } from '../providers/runtime';
import type { WorkspaceAccess } from './use-workspace-access';

/**
 * The guided tour of this workspace: steps bounded by the usable menu and effective rights, their saved progress, and
 * the live forms a step change must not discard.
 */
export function useConsoleGuide({
  runtime,
  sessionScope,
  identity,
  access,
  t,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  identity: Identity;
  access: Pick<
    WorkspaceAccess,
    'navigation' | 'platform' | 'permissionCodes' | 'hotelPermissions' | 'manager' | 'accessReady'
  >;
  t: Translate;
}) {
  const { navigation, platform, permissionCodes, hotelPermissions, manager, accessReady } = access;
  const agencyWorkspace = useQuery({
    ...agencyWorkspaceQueryOptions(runtime.client, sessionScope),
    enabled: identity.type === 'AGENCY',
  });
  const sourceTourSteps = consoleOnboardingSteps(identity.type, navigation, {
    permissions: platform ? permissionCodes : hotelPermissions,
    manager,
    agencyCanManageMembers: agencyWorkspace.data?.canManage === true,
  });
  const tourSteps = sourceTourSteps.map((step) => ({
    ...step,
    title: t(step.title),
    description: t(step.description),
    chapter: step.chapter ? { ...step.chapter, title: t(step.chapter.title) } : undefined,
    example: step.example
      ? {
          rows: step.example.rows.map((row) => ({ label: t(row.label), value: t(row.value) })),
          note: step.example.note ? t(step.example.note) : undefined,
        }
      : undefined,
  }));
  const onboarding = useUserOnboarding({
    client: runtime.client,
    sessionScope,
    platform: 'CONSOLE',
    enabled: accessReady && (identity.type !== 'AGENCY' || agencyWorkspace.isSuccess),
    getSessionScope: runtime.getScope,
    steps: sourceTourSteps,
    progress: {
      storage: runtime.onboardingStorage,
      key: onboardingProgressKey(runtime.onboardingEnvironment, 'CONSOLE', identity),
    },
  });
  // A tour may change read screens, but never discards an edited live form.
  const editedForms = useRef(new WeakSet<HTMLFormElement>());
  const [guideBlocked, setGuideBlocked] = useState(0);
  useEffect(() => {
    const track = (event: Event) => {
      if (!(event.target instanceof HTMLElement)) return;
      const form = event.target.closest('form');
      if (form) editedForms.current.add(form);
    };
    document.addEventListener('input', track, true);
    document.addEventListener('change', track, true);
    return () => {
      document.removeEventListener('input', track, true);
      document.removeEventListener('change', track, true);
    };
  }, []);
  return { sourceTourSteps, tourSteps, onboarding, editedForms, guideBlocked, setGuideBlocked };
}

export type ConsoleGuide = ReturnType<typeof useConsoleGuide>;
