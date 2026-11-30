import { acceptsQuantity, documentTotal, type DocumentType } from '@repo/entities/inventory';
import type { Message } from '@repo/shared/i18n';
import { parseMoney } from '@repo/shared/lib';
import { countsItemTwice } from './post-inventory-document';

/** One stock document line as typed; `key` names the line while lines are added and removed. */
export interface DocumentLineText {
  key: string;
  itemId: string;
  qtyText: string;
  costText: string;
}
/** A line as the request sends it. */
export interface DocumentLine {
  itemId: string;
  qty: number;
  unitCost: number;
}

const quantityCopy: Record<DocumentType, Message> = {
  IN: { key: 'Nhập số lượng là số nguyên lớn hơn 0.' },
  OUT: { key: 'Nhập số lượng là số nguyên lớn hơn 0.' },
  ADJUST: { key: 'Nhập số lượng là số nguyên khác 0: số dương để tăng, số âm để giảm tồn.' },
  STOCKTAKE: { key: 'Nhập số lượng thực đếm là số nguyên từ 0.' },
};

/** One typed line read under the rules of `InventoryDocument` for its type, or why it cannot be. A blank cost is 0. */
export function readDocumentLine(
  type: DocumentType,
  line: DocumentLineText,
): { line: DocumentLine; problem?: never } | { line?: never; problem: Message } {
  if (!line.itemId) return { problem: { key: 'Chọn mặt hàng cho dòng này.' } };
  const qtyText = line.qtyText.trim();
  const qty = /^-?\d{1,9}$/.test(qtyText) ? Number(qtyText) : null;
  if (qty === null || !acceptsQuantity(type, qty)) return { problem: quantityCopy[type] };
  const unitCost = line.costText.trim() === '' ? 0 : parseMoney(line.costText);
  if (unitCost === null)
    return { problem: { key: 'Đơn giá không hợp lệ. Nhập số nguyên, không âm (VND) hoặc để trống.' } };
  return { line: { itemId: line.itemId, qty, unitCost } };
}

/**
 * The typed lines of a document read one by one: the readable lines, why each other line cannot be read (by key),
 * whether a stocktake counts an item twice and the value of the readable lines.
 */
export function readDocumentLines(type: DocumentType, lines: readonly DocumentLineText[]) {
  const readable: DocumentLine[] = [];
  const problems = new Map<string, Message>();
  for (const text of lines) {
    const read = readDocumentLine(type, text);
    if (read.line) readable.push(read.line);
    else problems.set(text.key, read.problem);
  }
  return { lines: readable, problems, duplicate: countsItemTwice(type, readable), total: documentTotal(readable) };
}
