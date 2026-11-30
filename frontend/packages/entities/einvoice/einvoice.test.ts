import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { einvoiceActions, einvoiceProviderQueryOptions, einvoiceSchema, einvoiceSummaryQueryOptions } from '.';

const invoice = (change: object = {}) =>
  einvoiceSchema.parse({
    id: 'e1',
    code: 'HD-0001',
    bookingId: 'b1',
    bookingCode: 'BK-1',
    issueMode: 'PROVIDER_API',
    provider: 'MISA',
    status: 'DRAFT',
    statusSource: null,
    buyerName: 'Nguyễn Văn A',
    buyerLegalName: null,
    buyerTaxCode: null,
    buyerAddress: null,
    buyerEmail: null,
    buyerPhone: null,
    sellerName: null,
    sellerTaxCode: null,
    sellerAddress: null,
    sellerPhone: null,
    sellerEmail: null,
    sellerBankAccount: null,
    sellerBankName: null,
    serial: '1C26TAA',
    template: null,
    paymentMethod: 'TM/CK',
    baseAmount: 1000000,
    vatPercent: 8,
    vatAmount: 80000,
    total: 1080000,
    invoiceNo: null,
    lookupCode: null,
    lookupUrl: null,
    issuedAt: null,
    exportedAt: null,
    providerRefId: 'ref',
    providerExternalId: null,
    providerTransactionId: null,
    providerOutcomeUnknown: false,
    previewUrl: null,
    previewExpiresAt: null,
    reconcileAttempts: 0,
    nextReconcileAt: null,
    cancelReason: null,
    note: null,
    version: 0,
    createdBy: null,
    createdAt: '2026-09-25T00:00:00Z',
    updatedAt: '2026-09-25T00:00:00Z',
    lines: [],
    ...change,
  });

it('retains the actual native Folio with no fabricated Booking', () => {
  expect(invoice({ bookingId: null, bookingCode: null, folioId: 'folio' })).toMatchObject({
    bookingId: null,
    folioId: 'folio',
  });
  expect(invoice()).toMatchObject({ folioId: null });
});

it('offers invoice actions as EinvoiceRules allows them', () => {
  expect(einvoiceActions(invoice())).toMatchObject({
    edit: true,
    preview: true,
    issue: false,
    manualIssue: true,
    cancel: true,
    inMisa: false,
    delete: true,
  });
  expect(einvoiceActions(invoice({ status: 'REVIEWED' }))).toMatchObject({
    issue: true,
    edit: false,
    manualIssue: false,
  });
  // MISA holds the unsigned draft: the operator records the number once signed, or cancels once deleted in MISA.
  expect(einvoiceActions(invoice({ status: 'AWAITING_SIGNATURE' }))).toMatchObject({
    manualIssue: true,
    cancel: true,
    inMisa: true,
    issue: false,
  });
  // Still being sent or processed: the reconcile job settles it.
  for (const status of ['ISSUING', 'PROCESSING'] as const) {
    expect(einvoiceActions(invoice({ status, providerTransactionId: 't' }))).toMatchObject({
      manualIssue: false,
      cancel: false,
      export: true,
    });
  }
  expect(einvoiceActions(invoice({ status: 'ISSUED', invoiceNo: '1' }))).toMatchObject({
    manualIssue: false,
    cancel: true,
    inMisa: true,
  });
  expect(einvoiceActions(invoice({ issueMode: 'MANUAL_DRAFT', provider: null, status: 'ISSUED' }))).toMatchObject({
    cancel: true,
    inMisa: false,
    preview: false,
  });
  for (const change of [{ providerOutcomeUnknown: true }, { providerTransactionId: 't' }]) {
    expect(einvoiceActions(invoice({ status: 'FAILED', ...change }))).toMatchObject({
      manualIssue: true,
      cancel: true,
      inMisa: true,
    });
  }
  expect(einvoiceActions(invoice({ status: 'FAILED', providerOutcomeUnknown: true }))).toMatchObject({
    edit: false,
    preview: false,
  });
  expect(einvoiceActions(invoice({ status: 'FAILED' }))).toMatchObject({
    cancel: true,
    inMisa: false,
    manualIssue: false,
    preview: true,
  });
  expect(einvoiceActions(invoice({ status: 'CANCELLED', cancelReason: 'Sai' }))).toMatchObject({
    export: false,
    cancel: false,
    delete: true,
  });
});

it('requires external cancellation reconciliation for manual exports and issued invoices too', () => {
  expect(einvoiceActions(invoice()).requiresCancellationReconciliation).toBe(false);
  for (const change of [
    { issueMode: 'MANUAL_DRAFT', provider: null, status: 'ISSUED' },
    { issueMode: 'MANUAL_DRAFT', provider: null, status: 'EXPORTED' },
    { issueMode: 'MANUAL_DRAFT', provider: null, exportedAt: '2026-09-25T00:00:00Z' },
    { status: 'FAILED', providerOutcomeUnknown: true },
    { status: 'FAILED', providerTransactionId: 'transaction' },
  ]) {
    expect(einvoiceActions(invoice(change)).requiresCancellationReconciliation).toBe(true);
  }
  expect(einvoiceActions(invoice({ status: 'FAILED', providerOutcomeUnknown: true })).issue).toBe(false);
});

it('reads a missing MISA connection (204) as null and the summary by status with its VAT policy', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(
      Response.json({ total: 3, byStatus: { DRAFT: 2, ISSUED: 1 }, vatEnabled: false, vatPercent: 8 }),
    );
  const queryClient = new QueryClient();
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    sessionScope: 's',
    accommodationId: 'h',
  };
  expect(await queryClient.fetchQuery(einvoiceProviderQueryOptions(d))).toBeNull();
  expect(await queryClient.fetchQuery(einvoiceSummaryQueryOptions(d))).toMatchObject({
    byStatus: { DRAFT: 2 },
    vatEnabled: false,
    vatPercent: 8,
  });
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    'https://test.invalid/api/einvoice/accommodations/h/provider',
    'https://test.invalid/api/einvoice/accommodations/h/invoices/summary',
  ]);
  queryClient.clear();
});
