import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { einvoiceKeys, einvoicePath, einvoiceSchema, type Einvoice } from '@repo/entities/einvoice';

// Source: backend einvoice EinvoiceRequests.kt and domain/service/EinvoiceInput.kt limits.
const text = (max: number) => z.string().trim().max(max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Vietnamese MST: 10 digits for the entity, or 10-3 digits for a dependent branch. */
const TAX_CODE = /^\d{10}(-\d{3})?$/;
/** Blank (no email) or an email address, as the backend accepts it. */
export const isEinvoiceBuyerEmail = (value: string) => {
  const email = value.trim();
  return email === '' || (email.length <= 160 && EMAIL.test(email));
};
/** Blank (no tax code) or 10 digits, optionally followed by `-` and a 3-digit branch code. */
export const isEinvoiceBuyerTaxCode = (value: string) => {
  const code = value.trim();
  return code === '' || TAX_CODE.test(code);
};
const buyer = {
  buyerLegalName: text(160),
  buyerTaxCode: z.string().trim().refine(isEinvoiceBuyerTaxCode),
  buyerAddress: text(300),
  buyerEmail: z.string().trim().refine(isEinvoiceBuyerEmail),
  buyerPhone: text(20),
  paymentMethod: text(40),
  note: text(1000),
};
export const einvoiceLineInputSchema = z.strictObject({
  description: z.string().trim().min(1).max(300),
  unit: text(40).optional(),
  quantity: z.number().int().min(1).max(100_000).optional(),
  unitPrice: z.number().int().min(-1_000_000_000).max(1_000_000_000),
});
/** A draft needs `lines`, a `bookingId` (lines from its folio) or a `baseAmount` (one service line). */
export const createEinvoiceInputSchema = z
  .strictObject({
    bookingId: z.string().min(1).optional(),
    folioId: z.string().min(1).optional(),
    buyerName: z.string().trim().max(160).optional(),
    buyerLegalName: buyer.buyerLegalName.optional(),
    buyerTaxCode: buyer.buyerTaxCode.optional(),
    buyerAddress: buyer.buyerAddress.optional(),
    buyerEmail: buyer.buyerEmail.optional(),
    buyerPhone: buyer.buyerPhone.optional(),
    paymentMethod: buyer.paymentMethod.optional(),
    vatPercent: z.number().int().min(0).max(100).optional(),
    baseAmount: z.number().int().min(0).optional(),
    lines: z.array(einvoiceLineInputSchema).min(1).max(80).optional(),
    note: buyer.note.optional(),
  })
  .refine((input) => input.bookingId || input.folioId || input.buyerName, {
    path: ['buyerName'],
    message: 'buyerName is required',
  })
  .refine((input) => input.bookingId || input.folioId || input.lines || input.baseAmount !== undefined, {
    path: ['baseAmount'],
    message: 'lines, folioId, bookingId or baseAmount is required',
  });
/** Buyer data, payment method and note; absent keeps, `null` clears an optional field. */
export const updateEinvoiceInputSchema = z.strictObject({
  buyerName: z.string().trim().min(1).max(160).optional(),
  buyerLegalName: buyer.buyerLegalName.nullable().optional(),
  buyerTaxCode: buyer.buyerTaxCode.nullable().optional(),
  buyerAddress: buyer.buyerAddress.nullable().optional(),
  buyerEmail: buyer.buyerEmail.nullable().optional(),
  buyerPhone: buyer.buyerPhone.nullable().optional(),
  paymentMethod: buyer.paymentMethod.nullable().optional(),
  note: buyer.note.nullable().optional(),
});
/** Records an invoice issued outside StayFlow (e.g. imported into MISA by hand). */
export const manualIssueInputSchema = z.strictObject({
  serial: z.string().trim().min(1).max(40),
  invoiceNo: z.string().trim().min(1).max(40),
  lookupCode: text(120).optional(),
  lookupUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(500)]).optional(),
  providerExternalId: text(120).optional(),
  issuedAt: z.iso.datetime({ offset: true }).optional(),
});
/** Why an invoice is cancelled; it stays on the cancelled invoice. */
export const cancelEinvoiceReasonSchema = z.string().trim().min(1).max(500);
export type CreateEinvoiceInput = z.input<typeof createEinvoiceInputSchema>;
export type UpdateEinvoiceInput = z.input<typeof updateEinvoiceInputSchema>;
export type ManualIssueInput = z.input<typeof manualIssueInputSchema>;
export type EinvoiceAction =
  | { kind: 'create'; input: CreateEinvoiceInput }
  | { kind: 'update'; id: string; input: UpdateEinvoiceInput }
  | { kind: 'delete'; id: string }
  | { kind: 'preview' | 'issue'; id: string }
  | { kind: 'manual-issued'; id: string; input: ManualIssueInput }
  | { kind: 'cancel'; id: string; reason: string };

export interface IssueEinvoiceDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

const blank = <T extends Record<string, unknown>>(input: T, value: undefined | null) =>
  Object.fromEntries(Object.entries(input).map(([key, entry]) => [key, entry === '' ? value : entry])) as T;

function invoiceRequest(accommodationId: string, action: EinvoiceAction) {
  if (action.kind === 'create') {
    return {
      path: einvoicePath(accommodationId),
      method: 'POST',
      json: blank(createEinvoiceInputSchema.parse(action.input), undefined),
    };
  }
  const path = einvoicePath(accommodationId, action.id);
  switch (action.kind) {
    case 'update':
      return { path, method: 'PATCH', json: blank(updateEinvoiceInputSchema.parse(action.input), null) };
    case 'delete':
      return { path, method: 'DELETE', json: undefined };
    case 'manual-issued':
      return {
        path: `${path}/manual-issued`,
        method: 'POST',
        json: blank(manualIssueInputSchema.parse(action.input), undefined),
      };
    case 'cancel':
      return {
        path: `${path}/cancel`,
        method: 'POST',
        json: { reason: cancelEinvoiceReasonSchema.parse(action.reason) },
      };
    default:
      return { path: `${path}/${action.kind}`, method: 'POST', json: undefined };
  }
}

/**
 * Invoice lifecycle: draft, edit, delete, MISA preview (review) and issue, manual issue and cancel. MISA is settled
 * by hand: once the operator checks MISA, a manual issue records the number it gave and a cancel ends the rest.
 * Returns the updated invoice, or `null` after a delete.
 */
export function issueEinvoiceMutationOptions(d: IssueEinvoiceDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (action: EinvoiceAction): Promise<Einvoice | null> => {
      const { path, method, json } = invoiceRequest(d.accommodationId, action);
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      let invoice: Einvoice | null = null;
      if (action.kind === 'delete') unwrapApiResult(await d.client.requestVoid(path, { method }));
      else invoice = unwrapApiResult(await d.client.request(path, einvoiceSchema, { method, json }));
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await d.queryClient.invalidateQueries({ queryKey: einvoiceKeys.invoices(d.sessionScope, d.accommodationId) });
      return invoice;
    },
  });
}

/** The 19-column xlsx (18 DiPMS columns plus a trailing buyer company name) for manual import into MISA; exporting a draft marks it EXPORTED. */
export function exportEinvoiceMutationOptions(d: IssueEinvoiceDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (invoice: Pick<Einvoice, 'id' | 'code'>) => {
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const blob = unwrapApiResult(await d.client.requestBlob(`${einvoicePath(d.accommodationId, invoice.id)}/export`));
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await d.queryClient.invalidateQueries({ queryKey: einvoiceKeys.invoices(d.sessionScope, d.accommodationId) });
      return { blob, filename: `${invoice.code}.xlsx` };
    },
  });
}
