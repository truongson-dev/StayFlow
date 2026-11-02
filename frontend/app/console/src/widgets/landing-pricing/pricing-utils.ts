import type { Lang } from '@/shared/landing-i18n';

// vi groups thousands with '.' and suffixes 'đ' with no space (299.000đ);
// en/ko group with ',' and use the '₫' glyph, matching the existing copy.
export function formatVnd(amount: number, lang: Lang): string {
  const grouped = amount.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US');
  const symbol = lang === 'vi' ? 'đ' : '₫';
  return `${grouped}${symbol}`;
}

export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((acc, [key, value]) => acc.split(`{${key}}`).join(String(value)), template);
}
