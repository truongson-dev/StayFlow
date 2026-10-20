import { useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createOnboardingApi, type OnboardingPlatform } from '@repo/entities/session';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { finishOnboarding, type OnboardingOutcome } from './api/finish-onboarding';
import { createOnboardingGuide } from './model/onboarding-guide';
import type { OnboardingProgress } from './model/onboarding-progress';

export { onboardingProgressKey } from './model/onboarding-progress';
export type { OnboardingProgress } from './model/onboarding-progress';

type SaveOutcome = {
  key: string;
  client: HttpClient;
  sessionScope: string;
  platform: OnboardingPlatform;
  outcome: OnboardingOutcome;
};
const queryKey = (sessionScope: string, platform: OnboardingPlatform) =>
  ['session', sessionScope, 'onboarding', platform] as const;

/** Session-scoped state; a failed metadata request must never interrupt hotel operations. */
export function useUserOnboarding({
  client,
  sessionScope,
  platform,
  enabled,
  getSessionScope,
  steps,
  progress,
}: {
  client: HttpClient;
  sessionScope: string;
  platform: OnboardingPlatform;
  enabled: boolean;
  getSessionScope: () => string | null;
  steps?: readonly { id: string }[];
  progress?: OnboardingProgress;
}) {
  const cache = useQueryClient();
  const key = JSON.stringify([sessionScope, platform, progress?.key ?? null]);
  const mounted = useRef(true);
  const active = useRef({ key, sessionScope, platform, enabled, getSessionScope });
  active.current = { key, sessionScope, platform, enabled, getSessionScope };
  const holder = useRef<{
    key: string;
    storage: OnboardingProgress['storage'] | undefined;
    guide: ReturnType<typeof createOnboardingGuide>;
  } | null>(null);
  if (!holder.current || holder.current.key !== key || holder.current.storage !== progress?.storage) {
    const guide: ReturnType<typeof createOnboardingGuide> = createOnboardingGuide({
      steps,
      progress,
      isCurrent: () =>
        mounted.current &&
        active.current.enabled &&
        active.current.key === key &&
        active.current.getSessionScope() === sessionScope &&
        holder.current?.guide === guide,
    });
    holder.current = { key, storage: progress?.storage, guide };
  }
  const guide = holder.current.guide;
  const navigation = useStore(guide.store);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const state = useQuery({
    queryKey: queryKey(sessionScope, platform),
    queryFn: async ({ signal }) => unwrapApiResult(await createOnboardingApi(client, platform).read(signal)),
    enabled,
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    if (!enabled || !state.isSuccess || state.isStale) return;
    void guide.offer(state.data.seen);
  }, [enabled, guide, state.isSuccess, state.isStale, state.data]);
  useEffect(() => guide.setSteps(steps), [guide, steps]);
  const saveIsCurrent = (input: SaveOutcome) =>
    mounted.current &&
    active.current.enabled &&
    active.current.key === input.key &&
    active.current.getSessionScope() === input.sessionScope;
  const save = useMutation({
    mutationFn: async (input: SaveOutcome) => {
      if (!saveIsCurrent(input)) return false;
      unwrapApiResult(await finishOnboarding(input.client, input.platform, input.outcome));
      return true;
    },
    onSuccess: (saved, input) => {
      if (!saved) return;
      const original = queryKey(input.sessionScope, input.platform);
      if (saveIsCurrent(input)) cache.setQueryData(original, { seen: true });
      else void cache.invalidateQueries({ queryKey: original, exact: true, refetchType: 'none' });
    },
    retry: false,
  });
  const finish = (outcome: OnboardingOutcome) => {
    const result = guide.finish();
    if (result && !result.replaying) save.mutate({ key, client, sessionScope, platform, outcome });
  };
  const saveBelongsToSession = save.variables?.key === key;
  return {
    /** Whether the offer is decided (or never made): other prompts wait for it so they never open under the tour. */
    settled: !enabled || !state.isPending,
    position: enabled ? navigation.position : null,
    replaying: navigation.replaying,
    resumePosition: navigation.resumePosition,
    next: guide.next,
    back: guide.back,
    jump: guide.jump,
    pause: guide.pause,
    resume: guide.resume,
    skip: () => finish('SKIPPED'),
    complete: () => finish('COMPLETED'),
    replay: guide.replay,
    saveFailed: saveBelongsToSession && save.isError,
    saveError: saveBelongsToSession ? save.error : null,
    retrySave: () => {
      if (saveBelongsToSession && save.variables && saveIsCurrent(save.variables)) save.mutate(save.variables);
    },
  };
}
