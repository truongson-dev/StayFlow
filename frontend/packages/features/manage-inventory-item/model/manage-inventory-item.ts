import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  catalogItemSchema,
  inventoryKeys,
  inventoryPath,
  itemGroupSchema,
  itemTypeSchema,
} from '@repo/entities/inventory';

// Source: backend inventory Create/UpdateItemRequest, CatalogItem and InventoryTextLimits.
const name = z.string().trim().min(1).max(160);
export const ITEM_UNIT_MAX = 40;
const unit = z.string().trim().min(1).max(ITEM_UNIT_MAX);
const price = z.number().int().min(0);
const lowThreshold = z.number().int().min(0).max(2_147_483_647);
export const createItemInputSchema = z.strictObject({
  name,
  type: itemTypeSchema,
  group: itemGroupSchema,
  /** Goods state a unit; absent on a service uses the backend default unit. */
  unit: unit.optional(),
  price,
  hasVat: z.boolean().optional(),
  lowThreshold: lowThreshold.optional(),
});
/** The item type never changes; `isActive: false` retires the item. */
export const updateItemInputSchema = z.strictObject({
  name: name.optional(),
  group: itemGroupSchema.optional(),
  unit: unit.optional(),
  price: price.optional(),
  hasVat: z.boolean().optional(),
  lowThreshold: lowThreshold.optional(),
  isActive: z.boolean().optional(),
});
export type CreateItemInput = z.input<typeof createItemInputSchema>;
export type UpdateItemInput = z.input<typeof updateItemInputSchema>;
export type InventoryItemAction =
  { kind: 'create'; input: CreateItemInput } | { kind: 'update'; id: string; input: UpdateItemInput };

export interface ManageInventoryItemDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

export function manageInventoryItemMutationOptions(d: ManageInventoryItemDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: InventoryItemAction) => {
      const base = `${inventoryPath(d.accommodationId)}/items`;
      const request =
        action.kind === 'create'
          ? { path: base, method: 'POST', json: createItemInputSchema.parse(action.input) }
          : {
              path: `${base}/${encodeURIComponent(action.id)}`,
              method: 'PATCH',
              json: updateItemInputSchema.parse(action.input),
            };
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const item = unwrapApiResult(
        await d.client.request(request.path, catalogItemSchema, { method: request.method, json: request.json }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await d.queryClient.invalidateQueries({
        queryKey: inventoryKeys.resource(d.sessionScope, d.accommodationId, 'items'),
      });
      return item;
    },
  });
}
