import { z } from 'zod';
import type { HttpClient } from '@repo/shared/api';

export type OnboardingPlatform = 'CONSOLE' | 'EXTENSION' | 'MOBILE';
export const onboardingStateSchema = z.object({ seen: z.boolean() });
export const onboardingPath = (platform: OnboardingPlatform) => `/api/authentication/me/onboarding/${platform}`;

export function createOnboardingApi(client: HttpClient, platform: OnboardingPlatform) {
  return {
    read: (signal?: AbortSignal) => client.request(onboardingPath(platform), onboardingStateSchema, { signal }),
  };
}
