import type { InventoryDocument } from '@repo/entities/inventory';

/** Draft receipts waiting to be posted, oldest document date first. */
export function receiptDrafts(documents: readonly InventoryDocument[]): InventoryDocument[] {
  return documents
    .filter((document) => document.type === 'IN' && document.status === 'DRAFT')
    .sort((a, b) => a.documentDate.localeCompare(b.documentDate) || a.code.localeCompare(b.code));
}
