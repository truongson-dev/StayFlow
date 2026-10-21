import type { SubscriptionPlan } from './subscription.schema';

/**
 * Entitlement codes a plan grants once sold. A combo owns none: it is the foundation plus its component clusters,
 * the composition the backend resolves for a subscription, so reading `permissionCodes` of a combo alone is always
 * empty. Other kinds grant exactly their own codes.
 */
export function planFeatureCodes(plan: SubscriptionPlan, catalog: readonly SubscriptionPlan[]): string[] {
  const parts =
    plan.kind === 'COMBO'
      ? [
          ...catalog.filter((p) => p.kind === 'BASE'),
          plan,
          ...catalog.filter((p) => plan.componentCodes.includes(p.code)),
        ]
      : [plan];
  return Array.from(new Set(parts.flatMap((p) => p.permissionCodes)));
}
