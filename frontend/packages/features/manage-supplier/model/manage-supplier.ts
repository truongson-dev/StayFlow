import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { inventoryKeys, inventoryPath, supplierSchema } from '@repo/entities/inventory';

// Source: backend inventory Create/UpdateSupplierRequest and InventoryTextLimits.
const contact = {
  phone: z.string().trim().max(40),
  email: z.string().trim().max(254),
  taxCode: z.string().trim().max(40),
  address: z.string().trim().max(300),
  note: z.string().trim().max(500),
};
const name = z.string().trim().min(1).max(160);
export const createSupplierInputSchema = z.strictObject({
  name,
  phone: contact.phone.optional(),
  email: contact.email.optional(),
  taxCode: contact.taxCode.optional(),
  address: contact.address.optional(),
  note: contact.note.optional(),
});
/** Contact fields: absent keeps, `null` clears. `isActive: false` is the supplier delete. */
export const updateSupplierInputSchema = z.strictObject({
  name: name.optional(),
  phone: contact.phone.nullable().optional(),
  email: contact.email.nullable().optional(),
  taxCode: contact.taxCode.nullable().optional(),
  address: contact.address.nullable().optional(),
  note: contact.note.nullable().optional(),
  isActive: z.boolean().optional(),
});
export type CreateSupplierInput = z.input<typeof createSupplierInputSchema>;
export type UpdateSupplierInput = z.input<typeof updateSupplierInputSchema>;
export type SupplierAction =
  { kind: 'create'; input: CreateSupplierInput } | { kind: 'update'; id: string; input: UpdateSupplierInput };

export interface ManageSupplierDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/** Blank optional text is sent as absent on create and as `null` (clear) on update. */
const clean = <T extends Record<string, unknown>>(input: T, blank: undefined | null) =>
  Object.fromEntries(Object.entries(input).map(([key, value]) => [key, value === '' ? blank : value])) as T;

export function manageSupplierMutationOptions(d: ManageSupplierDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: SupplierAction) => {
      const base = `${inventoryPath(d.accommodationId)}/suppliers`;
      const request =
        action.kind === 'create'
          ? { path: base, method: 'POST', json: clean(createSupplierInputSchema.parse(action.input), undefined) }
          : {
              path: `${base}/${encodeURIComponent(action.id)}`,
              method: 'PATCH',
              json: clean(updateSupplierInputSchema.parse(action.input), null),
            };
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const supplier = unwrapApiResult(
        await d.client.request(request.path, supplierSchema, { method: request.method, json: request.json }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await d.queryClient.invalidateQueries({
        queryKey: inventoryKeys.resource(d.sessionScope, d.accommodationId, 'suppliers'),
      });
      return supplier;
    },
  });
}
