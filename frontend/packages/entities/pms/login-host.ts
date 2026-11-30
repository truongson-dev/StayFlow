import type { Message } from '@repo/shared/i18n';

/*
 * The PMS address a receptionist types before StayFlow looks for a screen in it. The PMS is whatever software the
 * hotel runs, so nothing but this address says which web origin navigation may touch. This module is the single
 * place that turns the typed address into that origin, so the Settings card, the host-permission request and the
 * background navigation worker agree.
 */
export type PmsOriginResolution = { ok: true; origin: string } | { ok: false; error: Message };

/*
 * A bare host ("ten-khach-san.example.vn") or a full URL is accepted; only its scheme and host are kept. Only http(s)
 * is allowed. Errors are receptionist-facing messages the Settings card translates.
 */
export function resolvePmsOrigin(typed: string | undefined): PmsOriginResolution {
  const value = (typed ?? '').trim();
  if (!value) return { ok: false, error: { key: 'Nhập địa chỉ PMS của khách sạn.' } };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol === 'https:' || url.protocol === 'http:') return { ok: true, origin: url.origin };
  } catch {
    // Not a URL at all: the same receptionist-facing reason as an unsupported scheme.
  }
  return { ok: false, error: { key: 'Tên miền không hợp lệ: "{0}".', values: [value] } };
}
