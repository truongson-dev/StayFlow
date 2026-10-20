import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  acceptsQuantity,
  documentTotal,
  documentTypeSchema,
  inventoryDocumentSchema,
  inventoryKeys,
  inventoryPath,
  type DocumentType,
} from '@repo/entities/inventory';
import { debtKeys } from '@repo/entities/debt';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { documentPaymentInputSchema, owesMoney, type DocumentPaymentInput } from './document-payment';

// Source: backend inventory Create/UpdateDocumentRequest, InventoryDocument and InventoryLimits.
export const documentLineInputSchema = z.strictObject({
  itemId: z.string().min(1),
  qty: z.number().int(),
  unitCost: z.number().int().min(0).optional(),
});
const header = {
  documentDate: z.iso.date().optional(),
  note: z.string().trim().max(500),
};
const lines = z.array(documentLineInputSchema).min(1).max(200);

/** A stocktake counts each item once. */
export const countsItemTwice = (type: DocumentType, lines: readonly { itemId: string }[]) =>
  type === 'STOCKTAKE' && new Set(lines.map((line) => line.itemId)).size !== lines.length;

/** Mirrors `InventoryDocument` so an invalid draft is refused before any request. */
const checkDocument = (
  type: DocumentType,
  input: {
    supplierId?: string | null;
    payment?: DocumentPaymentInput | null;
    lines?: { itemId: string; qty: number; unitCost?: number }[];
  },
  context: z.RefinementCtx,
) => {
  input.lines?.forEach((line, index) => {
    if (!acceptsQuantity(type, line.qty))
      context.addIssue({ code: 'custom', path: ['lines', index, 'qty'], message: 'qty' });
  });
  if (input.lines && countsItemTwice(type, input.lines)) {
    context.addIssue({ code: 'custom', path: ['lines'], message: 'A stocktake counts each item once' });
  }
  if (input.payment && type !== 'IN') {
    context.addIssue({ code: 'custom', path: ['payment'], message: 'Only a receipt is paid for' });
  }
  // An edit without `lines` keeps the stored ones, whose total the backend checks.
  if (input.payment && input.lines && !owesMoney(type, documentTotal(input.lines))) {
    context.addIssue({ code: 'custom', path: ['payment'], message: 'A payment needs a total above 0' });
  }
  if (input.payment?.mode === 'LATER' && !input.supplierId) {
    context.addIssue({ code: 'custom', path: ['supplierId'], message: 'A payment made later is owed to a supplier' });
  }
};
export const createDocumentInputSchema = z
  .strictObject({
    type: documentTypeSchema,
    supplierId: z.string().min(1).optional(),
    documentDate: header.documentDate,
    payment: documentPaymentInputSchema.optional(),
    note: header.note.optional(),
    lines,
  })
  .superRefine((input, context) => checkDocument(input.type, input, context));
/**
 * A draft edit: `supplierId` / `payment` / `note` absent keeps, `null` clears; `lines` replaces every line. The
 * caller sends the whole header it shows so the refinement sees the resulting draft.
 */
export const updateDocumentInputSchema = z.strictObject({
  recounted: z.boolean().optional(),
  supplierId: z.string().min(1).nullable().optional(),
  documentDate: header.documentDate,
  payment: documentPaymentInputSchema.nullable().optional(),
  note: header.note.nullable().optional(),
  lines: lines.optional(),
});
/** The whole draft of a `type` document as an edit sends it, under every rule of `InventoryDocument`. */
export const documentDraftSchema = (type: DocumentType) =>
  updateDocumentInputSchema.superRefine((value, context) => checkDocument(type, value, context));
/** Voiding a document keeps its reason. */
export const voidDocumentInputSchema = z.strictObject({ reason: z.string().trim().min(1).max(500) });
export type CreateDocumentInput = z.input<typeof createDocumentInputSchema>;
export type UpdateDocumentInput = z.input<typeof updateDocumentInputSchema>;
export type InventoryDocumentAction =
  | { kind: 'create'; input: CreateDocumentInput }
  | { kind: 'update'; id: string; type: DocumentType; input: UpdateDocumentInput }
  | { kind: 'post'; id: string }
  | { kind: 'void'; id: string; reason: string };

export interface PostInventoryDocumentDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

function documentRequest(accommodationId: string, action: InventoryDocumentAction) {
  const base = `${inventoryPath(accommodationId)}/documents`;
  if (action.kind === 'create') {
    const input = createDocumentInputSchema.parse(action.input);
    return { path: base, method: 'POST', json: { ...input, note: input.note || undefined } };
  }
  const path = `${base}/${encodeURIComponent(action.id)}`;
  if (action.kind === 'update') {
    const input = documentDraftSchema(action.type).parse(action.input);
    return { path, method: 'PATCH', json: input.note === '' ? { ...input, note: null } : input };
  }
  if (action.kind === 'post') return { path: `${path}/post`, method: 'POST', json: undefined };
  return {
    path: `${path}/void`,
    method: 'POST',
    json: voidDocumentInputSchema.parse({ reason: action.reason }),
  };
}

/** Draft → post (moves stock, writes the cash line or opens the payable) or → void (reverses a posted document). */
export function postInventoryDocumentMutationOptions(d: PostInventoryDocumentDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: InventoryDocumentAction) => {
      const request = documentRequest(d.accommodationId, action);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const document = unwrapApiResult(
        await d.client.request(request.path, inventoryDocumentSchema, { method: request.method, json: request.json }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      // Posting and voiding move stock, and may write or reverse the cash line and open or void the supplier payable.
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: inventoryKeys.scope(d.sessionScope, d.accommodationId) }),
        ...(action.kind === 'post' || action.kind === 'void'
          ? [
              d.queryClient.invalidateQueries({ queryKey: debtKeys.scope(d.sessionScope, d.accommodationId) }),
              d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
              d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
            ]
          : []),
      ]);
      return document;
    },
  });
}
