import type { Einvoice, EinvoiceStatus, EinvoiceSummary } from '@repo/entities/einvoice';

/** Vietnamese catalog keys of the e-invoice statuses. */
export const einvoiceStatusLabels: Readonly<Record<EinvoiceStatus, string>> = {
  DRAFT: 'Nháp',
  EXPORTED: 'Đã xuất file',
  REVIEWED: 'Đã xem trước',
  ISSUING: 'Đang phát hành',
  AWAITING_SIGNATURE: 'Chờ ký số',
  PROCESSING: 'MISA đang xử lý',
  ISSUED: 'Đã phát hành',
  FAILED: 'Phát hành lỗi',
  CANCELLED: 'Đã hủy',
};
export const einvoiceStatusTone = (invoice: Pick<Einvoice, 'status' | 'providerOutcomeUnknown'>) =>
  invoice.providerOutcomeUnknown || invoice.status === 'FAILED'
    ? 'danger'
    : invoice.status === 'ISSUED'
      ? 'success'
      : invoice.status === 'CANCELLED'
        ? 'neutral'
        : invoice.status === 'DRAFT' || invoice.status === 'EXPORTED' || invoice.status === 'REVIEWED'
          ? 'warning'
          : 'info';

const stages = {
  draft: ['DRAFT', 'EXPORTED', 'REVIEWED'],
  pending: ['ISSUING', 'AWAITING_SIGNATURE', 'PROCESSING'],
  issued: ['ISSUED'],
  failed: ['FAILED'],
} as const satisfies Record<string, readonly EinvoiceStatus[]>;

/** Invoice counts per stage for the summary tiles; a status absent from the summary counts 0. */
export function einvoiceStages(summary: EinvoiceSummary) {
  const count = (statuses: readonly EinvoiceStatus[]) =>
    statuses.reduce((sum, status) => sum + (summary.byStatus[status] ?? 0), 0);
  return {
    total: summary.total,
    draft: count(stages.draft),
    pending: count(stages.pending),
    issued: count(stages.issued),
    failed: count(stages.failed),
  };
}

/**
 * A draft made at checkout has no creator: the backend drafts it itself (R7-console-03). Any other invoice without
 * one predates the actor record.
 */
export const einvoiceDraftedAtCheckout = (
  invoice: Pick<Einvoice, 'createdBy' | 'bookingId'> & Partial<Pick<Einvoice, 'folioId'>>,
) => invoice.createdBy === null && (invoice.bookingId !== null || !!invoice.folioId);

/** User-facing financial scope comes from explicit identifiers, never from a code prefix. */
