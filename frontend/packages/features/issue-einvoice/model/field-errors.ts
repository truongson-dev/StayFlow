import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import {
  cancelEinvoiceReasonSchema,
  createEinvoiceInputSchema,
  manualIssueInputSchema,
  updateEinvoiceInputSchema,
} from './issue-einvoice';

/** Invoice draft editor fields in visual order (the amount and VAT rate exist only on a new draft). */
export const einvoiceDraftFieldOrder = [
  'buyerName',
  'buyerLegalName',
  'buyerTaxCode',
  'buyerAddress',
  'buyerEmail',
  'buyerPhone',
  'paymentMethod',
  'baseAmount',
  'vatPercent',
  'note',
] as const;
export type EinvoiceDraftField = (typeof einvoiceDraftFieldOrder)[number];

const buyerNameMissing = { key: 'Nhập tên người mua.' };

type EinvoiceBuyerDraft = Record<
  | 'buyerName'
  | 'buyerLegalName'
  | 'buyerTaxCode'
  | 'buyerAddress'
  | 'buyerEmail'
  | 'buyerPhone'
  | 'paymentMethod'
  | 'note',
  string
>;

/**
 * Why the draft is refused, by field: `updateEinvoiceInputSchema` for an existing draft (it only edits its buyer),
 * `createEinvoiceInputSchema` for a new one as the editor sends it. `baseAmount` is the parsed amount text (null
 * when unreadable); `vatPercent` is undefined when the hotel rate applies (blank or VAT switched off) and null
 * when the text is not a whole number.
 */
export function einvoiceDraftFieldErrors(
  input: EinvoiceBuyerDraft & {
    existing: boolean;
    amountText: string;
    baseAmount: number | null;
    vatPercent: number | null | undefined;
  },
): FieldErrors<EinvoiceDraftField> {
  const { existing, amountText, baseAmount, vatPercent, ...buyer } = input;
  const parsed = existing
    ? updateEinvoiceInputSchema.safeParse(buyer)
    : createEinvoiceInputSchema.safeParse({
        ...buyer,
        baseAmount,
        ...(vatPercent === undefined ? {} : { vatPercent }),
      });
  const errors = zodFieldErrors(parsed.error, einvoiceDraftFieldOrder, {
    buyerName: textFieldCopy(buyerNameMissing),
    buyerLegalName: textFieldCopy({ key: 'Nhập tên đơn vị.' }),
    buyerTaxCode: { key: 'Mã số thuế phải gồm 10 chữ số, hoặc 10 chữ số kèm mã chi nhánh (0101234567-001).' },
    buyerAddress: textFieldCopy({ key: 'Nhập địa chỉ.' }),
    buyerEmail: { key: 'Email người mua không hợp lệ. Nhập email dạng ten@congty.vn hoặc để trống.' },
    buyerPhone: textFieldCopy({ key: 'Nhập số điện thoại.' }),
    paymentMethod: textFieldCopy({ key: 'Nhập hình thức thanh toán.' }),
    baseAmount: amountText.trim()
      ? { key: 'Số tiền không hợp lệ. Nhập số nguyên, không âm (VND).' }
      : { key: 'Nhập tiền trước thuế của hóa đơn.' },
    vatPercent: { key: 'Nhập số nguyên từ 0 đến 100.' },
    note: textFieldCopy({ key: 'Nhập ghi chú.' }),
  });
  // Zod runs the schema's "a lone draft names its buyer" refine only once every field passes; this shows it with the rest.
  if (!existing && !buyer.buyerName.trim()) errors.buyerName ??= buyerNameMissing;
  return errors;
}

/** Recording an invoice issued on MISA: in visual order. */
const issuedFields = ['serial', 'invoiceNo', 'lookupCode', 'lookupUrl'] as const;
export const manualIssueFieldOrder = [...issuedFields, 'confirmed'] as const;
export type ManualIssueField = (typeof manualIssueFieldOrder)[number];

/**
 * Why `manualIssueInputSchema` refuses the serial, number and lookup data MISA gave the invoice, by field, plus the
 * actor's confirmation that they checked it there: the request never carries it.
 */
export function manualIssueFieldErrors(input: {
  serial: string;
  invoiceNo: string;
  lookupCode: string;
  lookupUrl: string;
  confirmed: boolean;
}): FieldErrors<ManualIssueField> {
  const { confirmed, ...issued } = input;
  const errors: FieldErrors<ManualIssueField> = zodFieldErrors(
    manualIssueInputSchema.safeParse(issued).error,
    issuedFields,
    {
      serial: textFieldCopy({ key: 'Nhập ký hiệu hóa đơn.' }),
      invoiceNo: textFieldCopy({ key: 'Nhập số hóa đơn MISA đã cấp.' }),
      lookupCode: textFieldCopy({ key: 'Nhập mã tra cứu.' }),
      lookupUrl: {
        key: 'Nhập địa chỉ trang tra cứu bắt đầu bằng http:// hoặc https:// (tối đa 500 ký tự), hoặc để trống.',
      },
    },
  );
  if (!confirmed) errors.confirmed = { key: 'Đánh dấu xác nhận sau khi đã kiểm tra hóa đơn trên MISA.' };
  return errors;
}

/** Cancelling or deleting an invoice: in visual order. */
export const endEinvoiceFieldOrder = ['confirmed', 'reason'] as const;
export type EndEinvoiceField = (typeof endEinvoiceFieldOrder)[number];

/**
 * A cancellation keeps its reason (`cancelEinvoiceReasonSchema`); one that MISA must reconcile first also needs the
 * actor's confirmation, which the request never carries. A delete needs neither.
 */
export function endEinvoiceFieldErrors(input: {
  kind: 'cancel' | 'delete';
  reason: string;
  requiresMisaConfirmation: boolean;
  confirmed: boolean;
}): FieldErrors<EndEinvoiceField> {
  const errors: FieldErrors<EndEinvoiceField> = {};
  if (input.requiresMisaConfirmation && !input.confirmed)
    errors.confirmed = { key: 'Đánh dấu xác nhận sau khi đã đối soát và xử lý trên MISA.' };
  if (input.kind !== 'cancel') return errors;
  const reason = zodFieldErrors(
    cancelEinvoiceReasonSchema.safeParse(input.reason).error,
    ['reason'],
    { reason: textFieldCopy({ key: 'Nhập lý do hủy hóa đơn.' }) },
    () => 'reason',
  );
  return { ...errors, ...reason };
}
