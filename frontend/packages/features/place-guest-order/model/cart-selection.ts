import { guestItemLimit, type GuestItem } from '@repo/entities/guest-minimart';
import type { GuestCart } from './place-guest-order';

/** Source: PlaceGuestOrderRequest / InventoryLimits.ORDER_ITEMS. Counts distinct positive lines. */
const maxItems = 100;

export interface GuestCartIssue {
  kind: 'unavailable' | 'stock' | 'limit';
  itemId: string | null;
  requested: number;
  available?: number;
}

const quantities = (cart: GuestCart, reserved: GuestCart): Record<string, number> => {
  const combined = new Map<string, number>();
  for (const source of [cart, reserved])
    for (const [id, qty] of Object.entries(source)) if (qty > 0) combined.set(id, (combined.get(id) ?? 0) + qty);
  return Object.fromEntries(combined);
};

/** Reports every stale or overstocked line, including reserved selections; never repairs quantities silently. */
export function guestCartIssues(
  cart: GuestCart,
  catalog: readonly GuestItem[],
  reserved: GuestCart = {},
): GuestCartIssue[] {
  const combined = quantities(cart, reserved);
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const issues: GuestCartIssue[] = [];
  for (const [itemId, requested] of Object.entries(combined)) {
    const item = byId.get(itemId);
    if (!item) issues.push({ kind: 'unavailable', itemId, requested });
    else {
      const available = Math.max(0, guestItemLimit(item));
      if (requested > available) issues.push({ kind: 'stock', itemId, requested, available });
    }
  }
  const requested = Object.keys(combined).length;
  if (requested > maxItems) issues.push({ kind: 'limit', itemId: null, requested, available: maxItems });
  return issues;
}

/** Changes only the pending selection, reserving the cart's quantities and its distinct-line budget. */
export function changeGuestSelection(selection: GuestCart, cart: GuestCart, item: GuestItem, delta: number): GuestCart {
  if (!Number.isSafeInteger(delta) || delta === 0) return selection;
  const current = selection[item.id] ?? 0;
  const available = Math.max(0, guestItemLimit(item) - (cart[item.id] ?? 0));
  const qty = Math.max(0, Math.min(current + delta, available));
  if (qty === current) return selection;
  if (qty > 0 && !current && !((cart[item.id] ?? 0) > 0) && Object.keys(quantities(cart, selection)).length >= maxItems)
    return selection;
  const rest = Object.fromEntries(Object.entries(selection).filter(([id]) => id !== item.id));
  return qty > 0 ? { ...rest, [item.id]: qty } : rest;
}

/** The caller can show these issues while leaving both drafts intact for the guest to correct. */
export class GuestCartSelectionError extends Error {
  constructor(readonly issues: readonly GuestCartIssue[]) {
    super('Guest cart selection needs correction');
    this.name = 'GuestCartSelectionError';
  }
}

/** Adds the exact selected quantities or rejects the entire merge, retaining every original line. */
export function mergeGuestSelection(cart: GuestCart, selection: GuestCart, catalog: readonly GuestItem[]): GuestCart {
  const issues = guestCartIssues(cart, catalog, selection);
  if (issues.length) throw new GuestCartSelectionError(issues);
  return quantities(cart, selection);
}
