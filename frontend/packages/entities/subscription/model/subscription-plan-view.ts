import type { Message } from '@repo/shared/i18n';
import type { OwnerSubscription, SubscriptionPlan } from './subscription.schema';
import { capacityItems, subscriptionUsageTotals } from './subscription-capacity';

/**
 * The one name every screen gives a plan code: the purchasable "BASE" is a custom purchase, a plan the catalog has
 * keeps its catalog name (a trial included) and a plan the catalog no longer lists says so instead of leaking a code.
 */
export function subscriptionPlanLabel(code: string, catalog: readonly SubscriptionPlan[]): Message {
  if (code === 'BASE') return { key: 'Tùy chỉnh' };
  const plan = catalog.find((item) => item.code === code);
  return plan ? { key: '{0}', values: [plan.name] } : { key: 'Gói không còn trong danh mục' };
}

/**
 * The plans a subscription is made of, from the catalog data alone: the foundation, the clusters of its combo (a
 * trial's catalog entry already lists the clusters of its Business scope) and the feature clusters bought on top.
 * Capacity blocks are quantities, not features, and a combo's own name is the plan label rather than a feature.
 */
export function subscriptionComposition(
  subscription: Pick<OwnerSubscription, 'planCode' | 'optionCodes'>,
  catalog: readonly SubscriptionPlan[],
): SubscriptionPlan[] {
  const anchor = subscription.planCode === 'BASE' ? undefined : catalog.find((p) => p.code === subscription.planCode);
  const codes = [
    ...catalog.filter((p) => p.kind === 'BASE').map((p) => p.code),
    ...(anchor?.componentCodes ?? []),
    ...subscription.optionCodes,
  ];
  return Array.from(new Set(codes)).flatMap((code) => {
    const plan = catalog.find((p) => p.code === code);
    return plan && plan.kind !== 'CAPACITY' && plan.kind !== 'COMBO' ? [plan] : [];
  });
}

export type CapacityRow = {
  code: (typeof capacityItems)[number]['code'];
  label: (typeof capacityItems)[number]['label'];
  used: number;
  /** Null when no limit is recorded: the row shows no bar and no remainder. */
  limit: number | null;
  /** Never negative: a hotel list already over its limit has nothing left. */
  remaining: number | null;
  /** Share of the limit in use, 0..1; null without a limit. */
  ratio: number | null;
  /** The limit is reached or exceeded. */
  full: boolean;
};

const storedLimits = {
  propertyLimit: (s: OwnerSubscription) => [s.effectivePropertyLimit, s.contractPropertyLimit],
  roomLimit: (s: OwnerSubscription) => [s.effectiveRoomLimit, s.contractRoomLimit],
  staffLimit: (s: OwnerSubscription) => [s.effectiveStaffLimit, s.contractStaffLimit],
} as const;

/** Shared limits of a subscription against what its hotels use: the effective limit, else the plan's, else the contract's. */
export function subscriptionCapacityRows(
  subscription: OwnerSubscription,
  plan: SubscriptionPlan | undefined,
  usage: readonly { rooms: number; staff: number }[],
): CapacityRow[] {
  const totals = subscriptionUsageTotals(usage);
  return capacityItems.map(({ code, label, limit: key }) => {
    const [effective, contract] = storedLimits[key](subscription);
    const limit = effective ?? plan?.[key] ?? contract ?? null;
    const used = totals[key];
    return {
      code,
      label,
      used,
      limit,
      remaining: limit === null ? null : Math.max(0, limit - used),
      ratio: limit === null ? null : limit > 0 ? Math.min(1, used / limit) : 1,
      full: limit !== null && used >= limit,
    };
  });
}

/** Whole days from `now` to the end of a term, rounded up so the last day still counts; zero once it ended. */
export function subscriptionDaysLeft(expiresAt: string, now: number): number {
  const end = Date.parse(expiresAt);
  return Number.isNaN(end) ? 0 : Math.max(0, Math.ceil((end - now) / 86_400_000));
}
