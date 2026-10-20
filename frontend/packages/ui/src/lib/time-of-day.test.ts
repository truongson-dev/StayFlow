import { describe, expect, it } from 'vitest';
import { isTimeOfDay, parseTimeOfDay, timeOfDayDraft } from './time-of-day';

describe('24-hour time of day', () => {
  it('accepts only complete HH:mm times from 00:00 to 23:59', () => {
    expect(isTimeOfDay('00:00')).toBe(true);
    expect(isTimeOfDay('23:59')).toBe(true);
    expect(isTimeOfDay('24:00')).toBe(false);
    expect(isTimeOfDay('8:15')).toBe(false);
    expect(isTimeOfDay('08:60')).toBe(false);
    expect(isTimeOfDay('08:15 PM')).toBe(false);
    expect(isTimeOfDay(815)).toBe(false);
  });

  it('formats typed digits as HH:mm while typing', () => {
    expect(timeOfDayDraft('')).toBe('');
    expect(timeOfDayDraft('1')).toBe('1');
    expect(timeOfDayDraft('14')).toBe('14');
    expect(timeOfDayDraft('143')).toBe('14:3');
    expect(timeOfDayDraft('1430')).toBe('14:30');
    expect(timeOfDayDraft('14:305')).toBe('14:30');
    expect(timeOfDayDraft('8')).toBe('08');
    expect(timeOfDayDraft('815')).toBe('08:15');
    expect(timeOfDayDraft('08:1')).toBe('08:1');
    expect(timeOfDayDraft('ab9c')).toBe('09');
  });

  it('reads short and separated forms and rejects impossible times', () => {
    expect(parseTimeOfDay('8')).toBe('08:00');
    expect(parseTimeOfDay('14')).toBe('14:00');
    expect(parseTimeOfDay('815')).toBe('08:15');
    expect(parseTimeOfDay('0815')).toBe('08:15');
    expect(parseTimeOfDay('8:15')).toBe('08:15');
    expect(parseTimeOfDay(' 23:59 ')).toBe('23:59');
    expect(parseTimeOfDay('00:00')).toBe('00:00');
    expect(parseTimeOfDay('24')).toBeNull();
    expect(parseTimeOfDay('2460')).toBeNull();
    expect(parseTimeOfDay('20:5')).toBeNull();
    expect(parseTimeOfDay('08:15 PM')).toBeNull();
    expect(parseTimeOfDay('')).toBeNull();
  });
});
