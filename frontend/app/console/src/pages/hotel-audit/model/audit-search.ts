import { auditTitle } from './audit-copy';

export function normalizeAuditSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim().replace(/\s+/g, ' ');
}

/** Match the same localized titles the reader sees; the backend ORs these with business snapshot matches. */
export function auditSearchActions(
  search: string,
  actions: readonly string[],
  translate: (key: string) => string,
): string[] {
  const needle = normalizeAuditSearch(search);
  return needle ? actions.filter((action) => normalizeAuditSearch(auditTitle(action, translate)).includes(needle)) : [];
}
