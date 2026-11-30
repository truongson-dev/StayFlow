import type { DocumentType, InventoryDocument } from '@repo/entities/inventory';
import {
  documentDraftSchema,
  owesMoney,
  paymentDraftOf,
  paymentInputOf,
  readDocumentLines,
  type DocumentLineText,
  type DocumentPaymentDraft,
} from '@repo/features/post-inventory-document';

/** One editable line as typed; `key` keeps React rows stable while lines are added and removed. */
export type DraftLine = DocumentLineText;
export interface DocumentDraft {
  type: DocumentType;
  supplierId: string;
  documentDate: string | null;
  payment: DocumentPaymentDraft;
  note: string;
  lines: DraftLine[];
}

export const emptyLine = (key: string): DraftLine => ({ key, itemId: '', qtyText: '', costText: '' });

export function draftOf(document: InventoryDocument): DocumentDraft {
  return {
    type: document.type,
    supplierId: document.supplierId ?? '',
    documentDate: document.documentDate,
    payment: paymentDraftOf(document.payment),
    note: document.note ?? '',
    lines: document.lines.map((line) => ({
      key: line.id,
      itemId: line.itemId,
      qtyText: String(line.qty),
      costText: String(line.unitCost),
    })),
  };
}

/**
 * The request body shared by create and edit; `payment` is `null` when the document owes no money or none is chosen
 * yet (an edit then clears it). The whole is `null` while a line is unreadable or the document rules refuse it.
 */
export function draftInput(draft: DocumentDraft) {
  const parsed = readDocumentLines(draft.type, draft.lines);
  const input = {
    supplierId: draft.supplierId || null,
    ...(draft.documentDate ? { documentDate: draft.documentDate } : {}),
    payment: paymentInputOf(draft.payment, owesMoney(draft.type, parsed.total)),
    note: draft.note.trim() || null,
    lines: parsed.lines,
  };
  return parsed.problems.size === 0 && documentDraftSchema(draft.type).safeParse(input).success ? input : null;
}
