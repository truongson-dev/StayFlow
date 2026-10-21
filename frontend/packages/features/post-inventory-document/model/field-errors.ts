import type { DocumentType } from '@repo/entities/inventory';
import { textFieldCopy, zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { owesMoney, type DocumentPaymentDraft } from './document-payment';
import { readDocumentLines, type DocumentLineText } from './document-lines';
import { updateDocumentInputSchema, voidDocumentInputSchema } from './post-inventory-document';

/** A line is named `line.<key>`; `lines` is the line list as a whole (a stocktake item counted twice). */
export type InventoryDocumentField = `line.${string}` | 'lines' | 'supplierId' | 'payment' | 'note';

export const documentLineField = (key: string): InventoryDocumentField => `line.${key}`;

/** The document editor fields in visual order: the supplier, every line, the list, the payment, then the note. */
export function inventoryDocumentFieldOrder(lines: readonly { key: string }[]): InventoryDocumentField[] {
  return ['supplierId', ...lines.map((line) => documentLineField(line.key)), 'lines', 'payment', 'note'];
}

/**
 * Problems of a stock document draft, under the rules of `InventoryDocument`: every line names an item with a
 * quantity the type accepts and a readable cost (blank is 0), a stocktake counts each item once, a receipt paid
 * later is owed to a supplier, a receipt with money chooses how it was paid before it is posted (a draft may stay
 * undecided) and the note fits 500 characters. Lines are typed text and an unreadable line never reaches the request
 * schema (whose number type would stop its cross-line refinement), so the line and list rules run here on the
 * readable lines through the same predicates the schema refinement uses.
 */
export function inventoryDocumentFieldErrors(
  draft: {
    type: DocumentType;
    supplierId: string;
    payment: DocumentPaymentDraft;
    note: string;
    lines: readonly DocumentLineText[];
  },
  posting: boolean,
): FieldErrors<InventoryDocumentField> {
  const read = readDocumentLines(draft.type, draft.lines);
  const errors: FieldErrors<InventoryDocumentField> = {};
  if (
    draft.payment.mode === 'LATER' &&
    read.problems.size === 0 &&
    owesMoney(draft.type, read.total) &&
    !draft.supplierId
  )
    errors.supplierId = { key: 'Trả sau cần nhà cung cấp. Chọn nhà cung cấp hoặc chuyển sang Đã trả.' };
  for (const [key, problem] of read.problems) errors[documentLineField(key)] = problem;
  if (read.duplicate)
    errors.lines = { key: 'Phiếu kiểm kê chỉ đếm mỗi mặt hàng một lần. Gộp các dòng trùng mặt hàng.' };
  if (posting && !draft.payment.mode && read.problems.size === 0 && owesMoney(draft.type, read.total))
    errors.payment = { key: 'Chọn Đã trả hoặc Trả sau để nhập kho.' };
  // The note is sent as typed (blank clears it), so its refusal comes from the request schema.
  const note = updateDocumentInputSchema.pick({ note: true }).safeParse({ note: draft.note.trim() || null }).error;
  Object.assign(errors, zodFieldErrors(note, ['note'], { note: { key: 'Ghi chú tối đa 500 ký tự.' } }));
  return errors;
}

/** Voiding a document keeps its reason. */
export const voidDocumentFieldOrder = ['reason'] as const;
export type VoidDocumentField = (typeof voidDocumentFieldOrder)[number];

/** Why `voidDocumentInputSchema` refuses the void reason, by field. */
export function voidDocumentFieldErrors(input: { reason: string }): FieldErrors<VoidDocumentField> {
  return zodFieldErrors(voidDocumentInputSchema.safeParse(input).error, voidDocumentFieldOrder, {
    reason: textFieldCopy({ key: 'Nhập lý do hủy phiếu.' }),
  });
}
