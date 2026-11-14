const markText = <T extends string>(key: T): T => key;

/** Room revenue follows the finance-facing comma grouping and explicit đồng suffix. */
export function formatRoomRevenue(value: number | null | undefined): string {
  const amount = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount)} ${markText('đ')}`;
}
