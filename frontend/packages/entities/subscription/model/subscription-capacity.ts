import type { Message } from '@repo/shared/i18n';
import type { SubscriptionPlan } from './subscription.schema';

export const capacityItems = [
  { code: 'CAPACITY_PROPERTY', label: 'Cơ sở', limit: 'propertyLimit' },
  { code: 'CAPACITY_ROOMS', label: 'Phòng', limit: 'roomLimit' },
  { code: 'CAPACITY_STAFF', label: 'Nhân viên', limit: 'staffLimit' },
] as const;

/** Suggested quantities only; pricing, limits and purchase validation remain server-owned. */
export function initialCapacityQuantities(
  catalog: readonly SubscriptionPlan[],
  usage: { rooms: number; staff: number }[],
): Record<string, number> {
  const base = catalog.find((p) => p.kind === 'BASE');
  const totals = subscriptionUsageTotals(usage);
  return Object.fromEntries(
    capacityItems.flatMap(({ code, limit }) => {
      const item = catalog.find((p) => p.code === code && p.kind === 'CAPACITY');
      const block = item?.[limit] ?? 0;
      const included = base?.[limit];
      if (!item?.available || block <= 0 || included == null) return [];
      const quantity = Math.max(0, Math.ceil((totals[limit] - included) / block));
      return quantity > 0 ? [[code, quantity]] : [];
    }),
  );
}

/** Every request/current-plan reader uses the stored quantities; an absent capacity row is zero. */
export function subscriptionOptionLines(
  choice: { optionCodes: readonly string[]; optionQuantities?: Readonly<Record<string, number>> },
  catalog: readonly SubscriptionPlan[],
) {
  return choice.optionCodes.map((code) => ({
    code,
    name: catalog.find((p) => p.code === code)?.name ?? code,
    quantity: choice.optionQuantities?.[code] ?? 1,
  }));
}

export function subscriptionUsageTotals(usage: readonly { rooms: number; staff: number }[]) {
  return {
    propertyLimit: usage.length,
    roomLimit: usage.reduce((n, u) => n + u.rooms, 0),
    staffLimit: usage.reduce((n, u) => n + u.staff, 0),
  };
}

/** Stored catalog names are data; translate only the quantity notation around them. */
export function subscriptionLineMessage(line: { name: string; quantity: number }): Message {
  return line.quantity > 1
    ? { key: '{0} × {1}', values: [line.name, line.quantity] }
    : { key: '{0}', values: [line.name] };
}
