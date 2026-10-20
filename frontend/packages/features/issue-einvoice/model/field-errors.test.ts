import { describe, expect, it } from 'vitest';
import {
  einvoiceDraftFieldErrors,
  einvoiceDraftFieldOrder,
  endEinvoiceFieldErrors,
  manualIssueFieldErrors,
} from './field-errors';
import {
  cancelEinvoiceReasonSchema,
  createEinvoiceInputSchema,
  manualIssueInputSchema,
  updateEinvoiceInputSchema,
} from './issue-einvoice';

const buyer = {
  buyerName: 'Công ty A',
  buyerLegalName: '',
  buyerTaxCode: '',
  buyerAddress: '',
  buyerEmail: '',
  buyerPhone: '',
  paymentMethod: '',
  note: '',
};
const draft = {
  ...buyer,
  existing: false,
  amountText: '100000',
  baseAmount: 100000,
  vatPercent: undefined,
};

describe('einvoice draft field errors', () => {
  it('accepts a named buyer with an amount and the hotel VAT rate', () => {
    expect(einvoiceDraftFieldErrors(draft)).toEqual({});
    expect(einvoiceDraftFieldErrors({ ...draft, vatPercent: 100 })).toEqual({});
  });

  it('says how to fix each problem, in field order', () => {
    const errors = einvoiceDraftFieldErrors({
      ...draft,
      buyerName: ' ',
      buyerTaxCode: '123',
      buyerEmail: 'x@',
      amountText: '',
      baseAmount: null,
      vatPercent: 101,
    });
    expect(einvoiceDraftFieldOrder.filter((field) => errors[field])).toEqual([
      'buyerName',
      'buyerTaxCode',
      'buyerEmail',
      'baseAmount',
      'vatPercent',
    ]);
    expect(errors.baseAmount).toEqual({ key: 'Nhập tiền trước thuế của hóa đơn.' });
    expect(einvoiceDraftFieldErrors({ ...draft, amountText: 'x', baseAmount: null, vatPercent: null })).toEqual({
      baseAmount: { key: 'Số tiền không hợp lệ. Nhập số nguyên, không âm (VND).' },
      vatPercent: { key: 'Nhập số nguyên từ 0 đến 100.' },
    });
  });

  it('checks only the buyer of an existing draft', () => {
    expect(einvoiceDraftFieldErrors({ ...draft, existing: true, baseAmount: null, vatPercent: null })).toEqual({});
    expect(einvoiceDraftFieldErrors({ ...draft, existing: true, buyerName: ' ' })).toEqual({
      buyerName: { key: 'Nhập tên người mua.' },
    });
  });

  it('caps every buyer text at the schema limit', () => {
    expect(
      einvoiceDraftFieldErrors({
        ...draft,
        buyerName: 'x'.repeat(161),
        buyerLegalName: 'x'.repeat(161),
        buyerAddress: 'x'.repeat(301),
        buyerPhone: 'x'.repeat(21),
        paymentMethod: 'x'.repeat(41),
        note: 'x'.repeat(1001),
      }),
    ).toEqual({
      buyerName: { key: 'Tối đa {0} ký tự.', values: [160] },
      buyerLegalName: { key: 'Tối đa {0} ký tự.', values: [160] },
      buyerAddress: { key: 'Tối đa {0} ký tự.', values: [300] },
      buyerPhone: { key: 'Tối đa {0} ký tự.', values: [20] },
      paymentMethod: { key: 'Tối đa {0} ký tự.', values: [40] },
      note: { key: 'Tối đa {0} ký tự.', values: [1000] },
    });
  });

  it('never lets a schema refuse the draft without a field error', () => {
    const cases: {
      existing: boolean;
      buyer?: Partial<typeof buyer>;
      baseAmount?: number | null;
      vatPercent?: number | null;
    }[] = [
      { existing: false, buyer: { buyerName: '' } },
      { existing: false, buyer: { buyerTaxCode: '123' } },
      { existing: false, buyer: { buyerEmail: 'x@' } },
      { existing: false, baseAmount: null },
      { existing: false, vatPercent: 101 },
      { existing: false, vatPercent: null },
      { existing: false, buyer: { note: 'x'.repeat(1001) } },
      { existing: true, buyer: { buyerName: ' ' } },
      { existing: true, buyer: { buyerPhone: 'x'.repeat(21) } },
    ];
    for (const { existing, baseAmount = 100000, vatPercent, ...change } of cases) {
      const typed = { ...buyer, ...change.buyer };
      const parsed = existing
        ? updateEinvoiceInputSchema.safeParse(typed)
        : createEinvoiceInputSchema.safeParse({
            ...typed,
            baseAmount,
            ...(vatPercent === undefined ? {} : { vatPercent }),
          });
      expect(parsed.success).toBe(false);
      expect(
        Object.keys(einvoiceDraftFieldErrors({ ...draft, ...typed, existing, baseAmount, vatPercent })).length,
      ).toBeGreaterThan(0);
    }
  });
});

describe('manual issue field errors', () => {
  const issued = { serial: 'C25TAA', invoiceNo: '12', lookupCode: '', lookupUrl: '', confirmed: true };

  it('requires the serial, the number and the confirmation', () => {
    expect(manualIssueFieldErrors(issued)).toEqual({});
    expect(Object.keys(manualIssueFieldErrors({ ...issued, serial: ' ', invoiceNo: '', confirmed: false }))).toEqual([
      'serial',
      'invoiceNo',
      'confirmed',
    ]);
  });

  it('refuses a lookup page that is not a web address and too long values', () => {
    expect(manualIssueFieldErrors({ ...issued, lookupUrl: 'tracuu.misa.vn' })).toEqual({
      lookupUrl: {
        key: 'Nhập địa chỉ trang tra cứu bắt đầu bằng http:// hoặc https:// (tối đa 500 ký tự), hoặc để trống.',
      },
    });
    expect(manualIssueFieldErrors({ ...issued, lookupUrl: 'https://tracuu.misa.vn' })).toEqual({});
    expect(manualIssueFieldErrors({ ...issued, serial: 'x'.repeat(41), lookupCode: 'x'.repeat(121) })).toEqual({
      serial: { key: 'Tối đa {0} ký tự.', values: [40] },
      lookupCode: { key: 'Tối đa {0} ký tự.', values: [120] },
    });
  });

  it('never lets the schema refuse the record without a field error', () => {
    for (const change of [
      { serial: '' },
      { invoiceNo: 'x'.repeat(41) },
      { lookupCode: 'x'.repeat(121) },
      { lookupUrl: 'ftp://x.vn' },
      { lookupUrl: `https://x.vn/${'x'.repeat(500)}` },
    ]) {
      const { serial, invoiceNo, lookupCode, lookupUrl } = { ...issued, ...change };
      expect(manualIssueInputSchema.safeParse({ serial, invoiceNo, lookupCode, lookupUrl }).success).toBe(false);
      expect(Object.keys(manualIssueFieldErrors({ ...issued, ...change })).length).toBeGreaterThan(0);
    }
  });
});

describe('end einvoice field errors', () => {
  it('requires a reason to cancel and the MISA confirmation only when reconciling', () => {
    const cancel = { kind: 'cancel' as const, reason: '', requiresMisaConfirmation: true, confirmed: false };
    expect(Object.keys(endEinvoiceFieldErrors(cancel))).toEqual(['confirmed', 'reason']);
    expect(endEinvoiceFieldErrors({ ...cancel, reason: 'Sai thông tin', confirmed: true })).toEqual({});
    expect(endEinvoiceFieldErrors({ ...cancel, kind: 'delete', requiresMisaConfirmation: false })).toEqual({});
  });

  it('caps the cancellation reason at the schema limit, and every refusal lands on the reason', () => {
    const cancel = { kind: 'cancel' as const, reason: '', requiresMisaConfirmation: false, confirmed: false };
    expect(endEinvoiceFieldErrors({ ...cancel, reason: 'x'.repeat(501) })).toEqual({
      reason: { key: 'Tối đa {0} ký tự.', values: [500] },
    });
    for (const reason of ['', ' ', 'x'.repeat(501)]) {
      expect(cancelEinvoiceReasonSchema.safeParse(reason).success).toBe(false);
      expect(Object.keys(endEinvoiceFieldErrors({ ...cancel, reason }))).toEqual(['reason']);
    }
  });
});
