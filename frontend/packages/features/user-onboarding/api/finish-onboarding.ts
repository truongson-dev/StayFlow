import { z } from 'zod';
import { onboardingPath, type OnboardingPlatform } from '@repo/entities/session';
import type { HttpClient } from '@repo/shared/api';

export type OnboardingOutcome = 'COMPLETED' | 'SKIPPED';

/** Records on the account that the tour was completed or skipped on this platform. */
export const finishOnboarding = (client: HttpClient, platform: OnboardingPlatform, outcome: OnboardingOutcome) =>
  client.request(onboardingPath(platform), z.unknown(), { method: 'PUT', query: { outcome } });
