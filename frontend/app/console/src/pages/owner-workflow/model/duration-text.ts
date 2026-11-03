import type { Translate } from '@/shared/i18n';

/** A length of time in full words, such as "46 giây", "2 phút 54 giây" or "1 giờ 30 phút"; seconds are dropped from an hour on. */
export function durationText(seconds: number | null | undefined, t: Translate) {
  if (seconds == null || !Number.isFinite(seconds)) return '—';
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return t('{0} giây', total);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return minutes ? `${t('{0} giờ', hours)} ${t('{0} phút', minutes)}` : t('{0} giờ', hours);
  return rest ? `${t('{0} phút', minutes)} ${t('{0} giây', rest)}` : t('{0} phút', minutes);
}
