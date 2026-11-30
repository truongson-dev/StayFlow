import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  debtContactInput,
  debtKeys,
  debtKindSchema,
  debtPath,
  debtSchema,
  type DebtContactDraft,
} from '@repo/entities/debt';
import { inventoryKeys } from '@repo/entities/inventory';

// Source: backend finance Create/Update/VoidDebtRequest and FinanceTextLimits.
const partyName = z.string().trim().min(1).max(160);
const note = z.string().trim().max(500);
const { contactName, contactPhone, contactEmail } = debtContactInput;
const money = z.number().int().min(1);
export const createDebtInputSchema = z
  .strictObject({
    kind: debtKindSchema,
    partyName,
    supplierId: z.string().min(1).optional(),
    total: money,
    dueDate: z.iso.date().optional(),
    note: note.optional(),
    contactName: contactName.optional(),
    contactPhone: contactPhone.optional(),
    contactEmail: contactEmail.optional(),
  })
  .refine((input) => input.kind === 'AP' || input.supplierId === undefined, {
    path: ['supplierId'],
    message: 'A receivable has no supplier',
  });
/** `dueDate` / `note` / `contact*`: absent keeps the stored value, `null` clears it. */
export const updateDebtInputSchema = z.strictObject({
  version: z.number().int().min(0),
  partyName: partyName.optional(),
  total: money.optional(),
  dueDate: z.iso.date().nullable().optional(),
  note: note.nullable().optional(),
  contactName: contactName.nullable().optional(),
  contactPhone: contactPhone.nullable().optional(),
  contactEmail: contactEmail.nullable().optional(),
});
/** An edit sends every part, so a part emptied in the editor clears the stored one. */
export const updateContactInput = (draft: DebtContactDraft) => ({
  contactName: draft.contactName.trim() || null,
  contactPhone: draft.contactPhone.trim() || null,
  contactEmail: draft.contactEmail.trim() || null,
});
export type CreateDebtInput = z.input<typeof createDebtInputSchema>;
export type UpdateDebtInput = z.input<typeof updateDebtInputSchema>;
export type DebtAction =
  | { kind: 'create'; input: CreateDebtInput; idempotencyKey: string }
  | { kind: 'update'; id: string; input: UpdateDebtInput }
  | { kind: 'void'; id: string; version: number };

export interface ManageDebtDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

const blankToUndefined = <T extends { note?: string | null }>(input: T): T =>
  input.note === '' ? { ...input, note: undefined } : input;

export function manageDebtMutationOptions(d: ManageDebtDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: DebtAction) => {
      const request =
        action.kind === 'create'
          ? {
              path: debtPath(d.accommodationId),
              method: 'POST',
              json: blankToUndefined(createDebtInputSchema.parse(action.input)),
            }
          : action.kind === 'update'
            ? {
                path: debtPath(d.accommodationId, action.id),
                method: 'PATCH',
                json: updateDebtInputSchema.parse(action.input),
              }
            : {
                path: `${debtPath(d.accommodationId, action.id)}/void`,
                method: 'POST',
                json: { version: z.number().int().min(0).parse(action.version) },
              };
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const debt = unwrapApiResult(
        await d.client.request(request.path, debtSchema, {
          method: request.method,
          json: request.json,
          ...(action.kind === 'create'
            ? { headers: { 'Idempotency-Key': z.string().trim().min(1).max(200).parse(action.idempotencyKey) } }
            : {}),
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: debtKeys.scope(d.sessionScope, d.accommodationId) }),
        // A payable changes the supplier's open balance.
        d.queryClient.invalidateQueries({
          queryKey: inventoryKeys.resource(d.sessionScope, d.accommodationId, 'suppliers'),
        }),
      ]);
      return debt;
    },
  });
}
