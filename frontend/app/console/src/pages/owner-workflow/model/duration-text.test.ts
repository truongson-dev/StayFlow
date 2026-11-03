import { describe, expect, it } from 'vitest';
import { durationText } from './duration-text';

const t = (key: string, ...values: unknown[]) =>
  values.reduce<string>((text, value, i) => text.replace(`{${i}}`, String(value)), key);

describe('durationText', () => {
  it('writes the length in full words', () => {
    expect(durationText(46, t)).toBe('46 giây');
    expect(durationText(120, t)).toBe('2 phút');
    expect(durationText(174, t)).toBe('2 phút 54 giây');
    expect(durationText(5400, t)).toBe('1 giờ 30 phút');
    expect(durationText(7200, t)).toBe('2 giờ');
    expect(durationText(26700, t)).toBe('7 giờ 25 phút');
  });

  it('rounds to whole seconds and leaves a missing length as a dash', () => {
    expect(durationText(59.6, t)).toBe('1 phút');
    expect(durationText(null, t)).toBe('—');
    expect(durationText(Number.NaN, t)).toBe('—');
  });
});
