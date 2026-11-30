import { expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { isSubscriptionLockError } from './subscription-lock';

it('tells a plan lock refusal from any other failure', () => {
  const http = (code?: string) => new ApiRequestError({ kind: 'http', message: 'Failed', status: 403, code });
  expect(isSubscriptionLockError(http('SUBSCRIPTION_REQUIRED'))).toBe(true);
  expect(isSubscriptionLockError(http('SUBSCRIPTION_EXPIRED'))).toBe(true);
  expect(isSubscriptionLockError(http('SUBSCRIPTION_CHANGED'))).toBe(false);
  expect(isSubscriptionLockError(http())).toBe(false);
  expect(isSubscriptionLockError(new Error('SUBSCRIPTION_EXPIRED'))).toBe(false);
});
