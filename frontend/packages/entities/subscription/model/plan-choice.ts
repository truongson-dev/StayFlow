import { initialCapacityQuantities } from './subscription-capacity';
import type { OwnerSubscription, SubscriptionPlan } from './subscription.schema';

/** The foundation `BASE` is the "Tùy chỉnh" choice: the Owner builds a plan from clusters. */
const FOUNDATION = 'BASE';

/**
 * What an Owner can pick to buy: the custom foundation and every combo with fixed prices on sale. A trial, a contract
 * plan such as Enterprise (limits agreed per contract) and a combo that stopped selling are never offered, and the
 * backend refuses to quote them.
 */
export function selectablePlans(catalog: readonly SubscriptionPlan[]): SubscriptionPlan[] {
  const base = catalog.find((p) => p.kind === 'BASE');
  return [
    ...(base ? [base] : []),
    ...catalog.filter((p) => p.kind === 'COMBO' && p.available && p.propertyLimit !== null),
  ];
}

export type PlanChoice = { planCode: string | null; optionCodes: string[] };

/**
 * Where the configurator starts: a new subscription on the custom foundation; a current plan that is for sale with its
 * own clusters; and nothing at all when the current plan is not for sale (a trial, Enterprise, a retired combo), so the
 * Owner chooses and a plan that cannot be bought is never preselected or quoted.
 */
export function startingPlanChoice(
  catalog: readonly SubscriptionPlan[],
  current: Pick<OwnerSubscription, 'planCode' | 'optionCodes'> | undefined,
): PlanChoice {
  if (!current) return { planCode: FOUNDATION, optionCodes: [] };
  const plan = selectablePlans(catalog).find((p) => p.code === current.planCode);
  return plan
    ? { planCode: plan.code, optionCodes: [...new Set([...current.optionCodes, ...plan.componentCodes])] }
    : { planCode: null, optionCodes: [] };
}

/** Opening custom must not silently downgrade an existing custom purchase; add only what current usage needs. */
export function startingCustomPlanChoice(
  catalog: readonly SubscriptionPlan[],
  current: OwnerSubscription | undefined,
  usage: { rooms: number; staff: number }[],
) {
  const custom = current?.planCode === FOUNDATION ? current : undefined;
  const choice = startingPlanChoice(catalog, custom);
  const quantities = initialCapacityQuantities(catalog, usage);
  for (const code of choice.optionCodes) {
    if (catalog.find((p) => p.code === code)?.kind === 'CAPACITY')
      quantities[code] = Math.max(quantities[code] ?? 0, custom?.optionQuantities[code] ?? 1);
  }
  return {
    ...choice,
    optionCodes: [...new Set([...choice.optionCodes, ...Object.keys(quantities)])],
    optionQuantities: quantities,
  };
}

/** Restoring every combo component also restores its fixed limits: capacity cannot remain hidden in that choice. */
export function togglePlanFeature(
  catalog: readonly SubscriptionPlan[],
  choice: PlanChoice & { optionQuantities: Record<string, number> },
  code: string,
  checked: boolean,
) {
  const selected = [...choice.optionCodes.filter((item) => item !== code), ...(checked ? [code] : [])];
  const plan = catalog.find((item) => item.code === choice.planCode);
  if (plan?.kind !== 'COMBO' || !plan.componentCodes.every((item) => selected.includes(item)))
    return { optionCodes: selected, optionQuantities: choice.optionQuantities };
  const capacity = new Set(catalog.filter((item) => item.kind === 'CAPACITY').map((item) => item.code));
  return {
    optionCodes: selected.filter((item) => !capacity.has(item)),
    optionQuantities: Object.fromEntries(
      Object.entries(choice.optionQuantities).filter(([item]) => !capacity.has(item)),
    ),
  };
}
