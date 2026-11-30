import type { ProcessLoadHour } from '@repo/entities/process-map';
import type { Translate } from '@/shared/i18n';
import { toneWord, type HealthTone } from './process-stage-health';

/** How a case read: the colour scale of the process line, or no verdict while its steps have no standard time. */
export type LoadTone = HealthTone | 'none';

/** Stacking order from the bottom: on time first, so the late part sits on top where it is seen first. */
export const LOAD_TONES: readonly LoadTone[] = ['good', 'watch', 'warn', 'bad', 'none'];

/** Labels are spread so no more than this many sit under the bars of a narrow panel: 0, 3, ... 21 of the 24 hours. */
const MAX_LABELS = 8;

export interface LoadBar {
  hour: number;
  total: number;
  /** The tones that have cases, in stacking order; a zero part is not listed. */
  parts: { tone: LoadTone; count: number }[];
  /** Height against the busiest hour, 0-1. */
  scale: number;
}

/** Hours of a day; the axis always shows all of them. */
const DAY_HOURS = 24;

/** One bar for each of the 24 hours of the day, ascending. The server lists only the hours that have cases; the rest are empty bars. */
export function loadBars(hours: readonly ProcessLoadHour[]): LoadBar[] {
  const rows = Array.from({ length: DAY_HOURS }, (_, hour) => {
    const items = hours.filter((item) => item.hour === hour);
    const parts = LOAD_TONES.map((tone) => ({ tone, count: items.reduce((sum, item) => sum + item[tone], 0) })).filter(
      (part) => part.count > 0,
    );
    return { hour, parts, total: parts.reduce((sum, part) => sum + part.count, 0) };
  });
  const max = Math.max(0, ...rows.map((row) => row.total));
  return rows.map((row) => ({ ...row, scale: max > 0 ? row.total / max : 0 }));
}

/** The busiest hour; the earliest of those tied. Absent without any case. */
export function peakBar(bars: readonly LoadBar[]): LoadBar | undefined {
  return bars.reduce<LoadBar | undefined>(
    (peak, bar) =>
      bar.total > 0 && (!peak || bar.total > peak.total || (bar.total === peak.total && bar.hour < peak.hour))
        ? bar
        : peak,
    undefined,
  );
}

/** Every n-th bar carries its hour under it, starting with the first. */
export function labelEvery(barCount: number): number {
  return Math.max(1, Math.ceil(barCount / MAX_LABELS));
}

/** The word a tone is said with: the scale's own word, or "no standard" while the case has none to be judged by. */
export const loadToneWord = (tone: LoadTone, t: Translate) =>
  tone === 'none' ? t('Chưa có chuẩn') : toneWord(tone, t);

const toneName = (tone: LoadTone, t: Translate) => loadToneWord(tone, t).toLocaleLowerCase();

/** "9h: 12 lượt — đúng hạn 10, chậm 2": the parts with no case are left out. */
export function barTooltip(bar: LoadBar, t: Translate): string {
  const parts = bar.parts.map((part) => `${toneName(part.tone, t)} ${part.count}`).join(', ');
  return `${t('{0}h: {1} lượt', bar.hour, bar.total)} — ${parts}`;
}

/** "Cao điểm: 9–10h, 12 lượt": the hour is the one the cases started in, so it spans to the next. */
export function peakSummary(peak: LoadBar, t: Translate): string {
  return t('Cao điểm: {0}–{1}h, {2} lượt', peak.hour, peak.hour + 1, peak.total);
}
