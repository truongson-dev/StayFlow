import { z } from 'zod';

// Source: backend einvoice/adapter/inbound/web/response/EinvoiceResponses.kt and domain/model/EinvoiceStatus.kt.
const moneySchema = z.number().int();
const instant = z.iso.datetime({ offset: true });
export const einvoiceStatusSchema = z.enum([
  'DRAFT',
  'EXPORTED',
  'REVIEWED',
  'ISSUING',
  'AWAITING_SIGNATURE',
  'PROCESSING',
  'ISSUED',
  'FAILED',
  'CANCELLED',
]);
export const einvoiceStatuses = einvoiceStatusSchema.options;
export const einvoiceIssueModeSchema = z.enum(['MANUAL_DRAFT', 'PROVIDER_API']);

/** A null `vatPercent` marks a line not subject to VAT (KCT). */
export const einvoiceLineSchema = z.object({
  id: z.string(),
  lineNo: z.number().int(),
  description: z.string(),
  unit: z.string(),
  quantity: z.number().int(),
  unitPrice: moneySchema,
  amount: moneySchema,
  vatPercent: z.number().int().nullable(),
  vatAmount: moneySchema,
  total: moneySchema,
  refType: z.string().nullable(),
  refId: z.string().nullable(),
});
export const einvoiceSchema = z.object({
  id: z.string(),
  code: z.string(),
  bookingId: z.string().nullable(),
  bookingCode: z.string().nullable(),
  /** Financial owner and optional separate room scope; Booking remains commercial provenance. */
  folioId: z.string().nullable().default(null),
  issueMode: einvoiceIssueModeSchema,
  provider: z.string().nullable(),
  status: einvoiceStatusSchema,
  statusSource: z.string().nullable(),
  buyerName: z.string(),
  buyerLegalName: z.string().nullable(),
  buyerTaxCode: z.string().nullable(),
  buyerAddress: z.string().nullable(),
  buyerEmail: z.string().nullable(),
  buyerPhone: z.string().nullable(),
  sellerName: z.string().nullable(),
  sellerTaxCode: z.string().nullable(),
  sellerAddress: z.string().nullable(),
  sellerPhone: z.string().nullable(),
  sellerEmail: z.string().nullable(),
  sellerBankAccount: z.string().nullable(),
  sellerBankName: z.string().nullable(),
  serial: z.string(),
  template: z.string().nullable(),
  /** Free text printed on the invoice; drafts default to "TM/CK". */
  paymentMethod: z.string(),
  baseAmount: moneySchema,
  vatPercent: z.number().int(),
  vatAmount: moneySchema,
  total: moneySchema,
  invoiceNo: z.string().nullable(),
  lookupCode: z.string().nullable(),
  lookupUrl: z.string().nullable(),
  issuedAt: instant.nullable(),
  exportedAt: instant.nullable(),
  providerRefId: z.string(),
  providerExternalId: z.string().nullable(),
  providerTransactionId: z.string().nullable(),
  /** MISA may or may not have received the last submission; the operator checks MISA and records or cancels it. */
  providerOutcomeUnknown: z.boolean(),
  previewUrl: z.string().nullable(),
  previewExpiresAt: instant.nullable(),
  reconcileAttempts: z.number().int(),
  nextReconcileAt: instant.nullable(),
  cancelReason: z.string().nullable(),
  note: z.string().nullable(),
  version: z.number().int(),
  createdBy: z.object({ type: z.string(), id: z.string() }).nullable(),
  createdAt: instant,
  updatedAt: instant,
  lines: z.array(einvoiceLineSchema),
});
export const einvoicePageSchema = z.object({
  items: z.array(einvoiceSchema),
  page: z.number().int(),
  size: z.number().int(),
  hasNext: z.boolean(),
});
/** Invoice counts, not amounts, and the effective `tax.vat` a new draft starts from. */
export const einvoiceSummarySchema = z.object({
  total: z.number().int(),
  byStatus: z.partialRecord(einvoiceStatusSchema, z.number().int()),
  vatEnabled: z.boolean(),
  vatPercent: z.number().int(),
});
/** Never carries the secret, only whether one is stored. */
export const einvoiceProviderSchema = z.object({
  provider: z.string(),
  endpoint: z.string(),
  enabled: z.boolean(),
  taxCode: z.string(),
  username: z.string(),
  hasSecret: z.boolean(),
  createdAt: instant,
  updatedAt: instant,
});
export const connectionTestSchema = z.object({
  connected: z.boolean(),
  templates: z.array(z.object({ serial: z.string(), template: z.string(), name: z.string() })),
});

export type EinvoiceStatus = z.infer<typeof einvoiceStatusSchema>;
export type Einvoice = z.infer<typeof einvoiceSchema>;
export type EinvoiceLine = z.infer<typeof einvoiceLineSchema>;
export type EinvoiceSummary = z.infer<typeof einvoiceSummarySchema>;
export type EinvoiceProvider = z.infer<typeof einvoiceProviderSchema>;
export type ConnectionTest = z.infer<typeof connectionTestSchema>;

/**
 * Actions offered per invoice, mirroring `EinvoiceRules` (contract 07 §3). The backend stays authoritative;
 * these only hide actions that would certainly be refused.
 */
const misa = (invoice: Einvoice) => invoice.issueMode === 'PROVIDER_API';
/** MISA holds the invoice and the operator settles it by hand: signed (record the number) or deleted (cancel). */
const heldByMisa = (invoice: Einvoice) =>
  misa(invoice) &&
  (invoice.status === 'AWAITING_SIGNATURE' ||
    (invoice.status === 'FAILED' && (invoice.providerOutcomeUnknown || invoice.providerTransactionId !== null)));
export const einvoiceActions = (invoice: Einvoice) => {
  const { status } = invoice;
  const unknown = invoice.providerOutcomeUnknown;
  return {
    edit: !unknown && (status === 'DRAFT' || status === 'EXPORTED' || status === 'FAILED'),
    export: status !== 'CANCELLED',
    preview:
      misa(invoice) &&
      !unknown &&
      (status === 'DRAFT' || status === 'EXPORTED' || status === 'REVIEWED' || status === 'FAILED'),
    issue: misa(invoice) && !unknown && status === 'REVIEWED',
    manualIssue: status === 'DRAFT' || status === 'EXPORTED' || heldByMisa(invoice),
    /** ISSUING and PROCESSING stay with the reconcile job; a FAILED invoice MISA refused is cancelled too (E6). */
    cancel:
      status === 'DRAFT' ||
      status === 'EXPORTED' ||
      status === 'REVIEWED' ||
      status === 'AWAITING_SIGNATURE' ||
      status === 'ISSUED' ||
      status === 'FAILED',
    /** MISA holds it (unsigned, issued, or maybe received): what is recorded or cancelled here is done in MISA first. */
    inMisa: heldByMisa(invoice) || (misa(invoice) && status === 'ISSUED'),
    /** A manual export may have been imported externally even without an API transaction id. */
    requiresCancellationReconciliation:
      heldByMisa(invoice) || status === 'ISSUED' || status === 'EXPORTED' || invoice.exportedAt !== null,
    delete:
      !unknown &&
      invoice.exportedAt === null &&
      invoice.issuedAt === null &&
      invoice.invoiceNo === null &&
      invoice.previewUrl === null &&
      invoice.providerExternalId === null &&
      invoice.providerTransactionId === null &&
      ((status === 'DRAFT' && invoice.cancelReason === null) ||
        (status === 'CANCELLED' && !!invoice.cancelReason?.trim())),
  };
};
