import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { einvoiceKeys } from '@repo/entities/einvoice';
import {
  exportEinvoiceMutationOptions,
  isEinvoiceBuyerEmail,
  isEinvoiceBuyerTaxCode,
  issueEinvoiceMutationOptions,
  type EinvoiceAction,
} from '.';

const invoice = {
  id: 'e1',
  code: 'EIV26-0001',
  bookingId: null,
  bookingCode: null,
  issueMode: 'PROVIDER_API',
  provider: 'MISA',
  status: 'DRAFT',
  statusSource: null,
  buyerName: 'Công ty B',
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
  serial: '1C26TYY',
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
  providerRefId: 'r',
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
};

function setup() {
  const queryClient = new QueryClient();
  const fetcher = vi.fn<typeof fetch>(async (_url, init) =>
    init?.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : init?.method === 'GET' || init?.method === undefined
        ? new Response(new Blob(['xlsx']), { headers: { 'content-type': 'application/octet-stream' } })
        : Response.json(invoice),
  );
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope: () => 's',
    accommodationId: 'h',
  };
  const run = (action: EinvoiceAction) =>
    queryClient.getMutationCache().build(queryClient, issueEinvoiceMutationOptions(d)).execute(action);
  return { queryClient, fetcher, run, d };
}

it('creates an invoice of one Folio with no Booking', async () => {
  const { queryClient, fetcher, run } = setup();
  fetcher.mockImplementation(async () => Response.json({ ...invoice, folioId: 'folio' }));
  const result = await run({ kind: 'create', input: { folioId: 'folio', buyerName: ' Buyer ' } });
  expect(result).toMatchObject({ bookingId: null, folioId: 'folio' });
  const init = fetcher.mock.calls[0]?.[1];
  expect(JSON.parse(String(init?.body))).toEqual({ folioId: 'folio', buyerName: 'Buyer' });
  queryClient.clear();
});

it('drives the invoice lifecycle with the backend bodies and refreshes invoices', async () => {
  const { queryClient, fetcher, run } = setup();
  queryClient.setQueryData(einvoiceKeys.summary('s', 'h'), {});
  queryClient.setQueryData(einvoiceKeys.provider('s', 'h'), null);
  await run({
    kind: 'create',
    input: { buyerName: ' Công ty B ', buyerTaxCode: '', baseAmount: 1000000, vatPercent: 8 },
  });
  await run({ kind: 'update', id: 'e1', input: { buyerEmail: '', paymentMethod: 'CK' } });
  await run({ kind: 'preview', id: 'e1' });
  await run({ kind: 'issue', id: 'e1' });
  await run({ kind: 'manual-issued', id: 'e1', input: { serial: '1C26TYY', invoiceNo: '0000123', lookupUrl: '' } });
  await run({ kind: 'cancel', id: 'e1', reason: 'Sai thông tin' });
  expect(await run({ kind: 'delete', id: 'e1' })).toBeNull();
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(
    calls.map(([url, init]) => [
      url.replace('https://test.invalid/api/einvoice/accommodations/h/invoices', ''),
      init.method,
      init.body ? JSON.parse(String(init.body)) : undefined,
    ]),
  ).toEqual([
    ['', 'POST', { buyerName: 'Công ty B', baseAmount: 1000000, vatPercent: 8 }],
    ['/e1', 'PATCH', { buyerEmail: null, paymentMethod: 'CK' }],
    ['/e1/preview', 'POST', undefined],
    ['/e1/issue', 'POST', undefined],
    ['/e1/manual-issued', 'POST', { serial: '1C26TYY', invoiceNo: '0000123' }],
    ['/e1/cancel', 'POST', { reason: 'Sai thông tin' }],
    ['/e1', 'DELETE', undefined],
  ]);
  expect(queryClient.getQueryState(einvoiceKeys.summary('s', 'h'))?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(einvoiceKeys.provider('s', 'h'))?.isInvalidated).toBe(false);
  queryClient.clear();
});

it('refuses drafts without a buyer or amount, bad emails and blank cancel reasons', async () => {
  const { fetcher, run } = setup();
  await expect(run({ kind: 'create', input: { baseAmount: 1 } })).rejects.toThrow();
  await expect(run({ kind: 'create', input: { buyerName: 'A' } })).rejects.toThrow();
  await expect(run({ kind: 'create', input: { buyerName: 'A', baseAmount: 1, buyerEmail: 'x' } })).rejects.toThrow();
  await expect(
    run({ kind: 'create', input: { buyerName: 'A', baseAmount: 1, buyerTaxCode: '12345' } }),
  ).rejects.toThrow();
  await expect(run({ kind: 'update', id: 'e', input: { buyerTaxCode: '0101234567-1' } })).rejects.toThrow();
  await expect(run({ kind: 'cancel', id: 'e', reason: '' })).rejects.toThrow();
  await expect(
    run({ kind: 'manual-issued', id: 'e', input: { serial: 'S', invoiceNo: '1', lookupUrl: 'ftp://x' } }),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it('accepts a blank or 10 / 10-3 digit tax code and a blank or well-formed email, as the backend does', () => {
  for (const code of ['', ' ', '0101234567', ' 0101234567-001 ']) expect(isEinvoiceBuyerTaxCode(code)).toBe(true);
  for (const code of ['010123456', '01012345678', '0101234567001', '0101234567-01', '01012345AB', '0101234567 001'])
    expect(isEinvoiceBuyerTaxCode(code)).toBe(false);
  for (const email of ['', 'a@b.vn', ' a@b.vn ']) expect(isEinvoiceBuyerEmail(email)).toBe(true);
  for (const email of ['b@', 'a b@c.vn', `${'a'.repeat(160)}@b.vn`]) expect(isEinvoiceBuyerEmail(email)).toBe(false);
});

it('exports the xlsx as a named file and refreshes the list (a draft becomes EXPORTED)', async () => {
  const { queryClient, fetcher, d } = setup();
  queryClient.setQueryData(einvoiceKeys.list('s', 'h'), []);
  const file = await queryClient
    .getMutationCache()
    .build(queryClient, exportEinvoiceMutationOptions(d))
    .execute({ id: 'e1', code: 'EIV26-0001' });
  expect(file.filename).toBe('EIV26-0001.xlsx');
  expect(await file.blob.text()).toBe('xlsx');
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    'https://test.invalid/api/einvoice/accommodations/h/invoices/e1/export',
  );
  expect(queryClient.getQueryState(einvoiceKeys.list('s', 'h'))?.isInvalidated).toBe(true);
  queryClient.clear();
});
