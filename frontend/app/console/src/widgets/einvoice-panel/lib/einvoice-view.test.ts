import { expect, it } from 'vitest';
import { einvoiceDraftedAtCheckout, einvoiceStages, einvoiceStatusTone } from './einvoice-view';

it('counts invoices per stage and treats absent statuses as zero', () => {
  expect(
    einvoiceStages({
      total: 9,
      byStatus: { DRAFT: 2, REVIEWED: 1, PROCESSING: 1, ISSUED: 4, CANCELLED: 1 },
      vatEnabled: true,
      vatPercent: 8,
    }),
  ).toEqual({ total: 9, draft: 3, pending: 1, issued: 4, failed: 0 });
});

it('flags an unknown MISA outcome above the stored status', () => {
  expect(einvoiceStatusTone({ status: 'ISSUING', providerOutcomeUnknown: true })).toBe('danger');
  expect(einvoiceStatusTone({ status: 'ISSUING', providerOutcomeUnknown: false })).toBe('info');
  expect(einvoiceStatusTone({ status: 'ISSUED', providerOutcomeUnknown: false })).toBe('success');
});

it('tells a checkout draft from an invoice someone created', () => {
  expect(einvoiceDraftedAtCheckout({ createdBy: null, bookingId: 'bk-1' })).toBe(true);
  expect(einvoiceDraftedAtCheckout({ createdBy: { type: 'STAFF', id: 'staff' }, bookingId: 'bk-1' })).toBe(false);
  expect(einvoiceDraftedAtCheckout({ createdBy: null, bookingId: null })).toBe(false);
});

it('recognizes automatic native invoices without inventing a Booking and distinguishes explicit settlement scope', () => {
  expect(einvoiceDraftedAtCheckout({ createdBy: null, bookingId: null, folioId: 'folio' })).toBe(true);
  expect(
    einvoiceDraftedAtCheckout({ createdBy: { type: 'OWNER', id: 'owner' }, bookingId: null, folioId: 'folio' }),
  ).toBe(false);
});
