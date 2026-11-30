import { describe, expect, it } from 'vitest';
import { calendarMonthName, calendarMonthYearLabel } from './calendar';
import {
  calendarYearRange,
  calendarYears,
  chooseYear,
  clampYear,
  currentYearStep,
  finishYears,
  isMonthSelectable,
  isYearChoiceKey,
  monthFocusTarget,
  moveYear,
  openYears,
  selectYear,
  stepBack,
  type CalendarStep,
} from './calendar-years';

describe('year wheel range', () => {
  it('keeps the default span (120 years back to 10 ahead) when the caller gives no bounds', () => {
    expect(calendarYearRange({}, '2026-10-29', '2026-10-01')).toEqual({ first: 1906, last: 2036 });
    expect(calendarYears(calendarYearRange({}, '2026-10-29', '2026-10-01'))).toHaveLength(131);
  });

  it('runs from the year of min to the year of max, oldest first', () => {
    const range = calendarYearRange({ min: '1950-06-15', max: '2026-09-24' }, '2026-10-29', '1990-12-01');
    expect(range).toEqual({ first: 1950, last: 2026 });
    const years = calendarYears(range);
    expect(years[0]).toBe(1950);
    expect(years.at(-1)).toBe(2026);
    expect(years).not.toContain(1949);
    expect(years).not.toContain(2027);
    expect(years).toHaveLength(77);
  });

  it('takes one bound from the caller and the other from the default', () => {
    expect(calendarYearRange({ max: '2026-09-24' }, '2026-10-29', '2026-09-01')).toEqual({ first: 1906, last: 2026 });
    expect(calendarYearRange({ min: '1900-01-01' }, '2026-10-29', '2026-10-01')).toEqual({ first: 1900, last: 2036 });
  });

  it('grows the default span to the year the calendar shows, so the wheel always opens on it', () => {
    // No max: a stay or a record dated past today + 10 still has its own year on the wheel.
    expect(calendarYearRange({ min: '2026-10-29' }, '2026-10-29', '2051-06-01')).toEqual({ first: 2026, last: 2051 });
    expect(calendarYearRange({}, '2026-10-29', '2051-06-01')).toEqual({ first: 1906, last: 2051 });
    // No min: the same for a year before today - 120.
    expect(calendarYearRange({}, '2026-10-29', '1850-06-01')).toEqual({ first: 1850, last: 2036 });
    expect(calendarYearRange({ max: '2026-09-24' }, '2026-10-29', '1850-06-01')).toEqual({ first: 1850, last: 2026 });
  });

  it('never moves a bound the caller gave, even for a shown year outside it', () => {
    const bounded = { min: '1950-06-15', max: '2026-09-24' };
    expect(calendarYearRange(bounded, '2026-10-29', '2051-06-01')).toEqual({ first: 1950, last: 2026 });
    expect(calendarYearRange(bounded, '2026-10-29', '1850-06-01')).toEqual({ first: 1950, last: 2026 });
    // The one bound given holds; the other side is the default span, grown.
    expect(calendarYearRange({ max: '2026-09-24' }, '2026-10-29', '2051-06-01')).toEqual({ first: 1906, last: 2026 });
  });

  it('never returns an empty wheel when min lies after max', () => {
    expect(calendarYearRange({ min: '2030-01-01', max: '2020-01-01' }, '2026-10-29', '2030-01-01')).toEqual({
      first: 2030,
      last: 2030,
    });
  });

  it('clamps a year into the range', () => {
    const range = { first: 1950, last: 2026 };
    expect(clampYear(1990, range)).toBe(1990);
    expect(clampYear(1900, range)).toBe(1950);
    expect(clampYear(2040, range)).toBe(2026);
  });
});

describe('year wheel keyboard', () => {
  const range = { first: 1950, last: 2026 };

  it('steps one year with Up/Down and ten with PageUp/PageDown', () => {
    expect(moveYear(1990, 'ArrowUp', range)).toBe(1989);
    expect(moveYear(1990, 'ArrowDown', range)).toBe(1991);
    expect(moveYear(1990, 'PageUp', range)).toBe(1980);
    expect(moveYear(1990, 'PageDown', range)).toBe(2000);
  });

  it('jumps to the first and last year with Home and End', () => {
    expect(moveYear(1990, 'Home', range)).toBe(1950);
    expect(moveYear(1990, 'End', range)).toBe(2026);
  });

  it('stops at the ends of the range', () => {
    expect(moveYear(1950, 'ArrowUp', range)).toBe(1950);
    expect(moveYear(1955, 'PageUp', range)).toBe(1950);
    expect(moveYear(2026, 'ArrowDown', range)).toBe(2026);
    expect(moveYear(2020, 'PageDown', range)).toBe(2026);
  });

  it('chooses the year in the band with Enter and Space only', () => {
    expect(isYearChoiceKey('Enter')).toBe(true);
    expect(isYearChoiceKey(' ')).toBe(true);
    expect(isYearChoiceKey('ArrowDown')).toBe(false);
    expect(isYearChoiceKey('Tab')).toBe(false);
  });

  it('leaves every other key to the browser', () => {
    expect(moveYear(1990, 'Tab', range)).toBeNull();
    expect(moveYear(1990, 'ArrowLeft', range)).toBeNull();
    expect(moveYear(1990, 'Enter', range)).toBeNull();
  });
});

describe('month step', () => {
  it('disables the months wholly outside min and max, and only those', () => {
    const constraints = { min: '1950-06-15', max: '2026-09-24' };
    const open = (year: number) => Array.from({ length: 12 }, (_, i) => isMonthSelectable(year, i + 1, constraints));
    expect(open(1950)).toEqual([false, false, false, false, false, true, true, true, true, true, true, true]);
    expect(open(1990)).toEqual(Array(12).fill(true));
    expect(open(2026)).toEqual([true, true, true, true, true, true, true, true, true, false, false, false]);
    expect(open(1949).some(Boolean)).toBe(false);
    expect(open(2027).some(Boolean)).toBe(false);
  });

  it('keeps every month selectable when the caller gives no bounds', () => {
    expect(isMonthSelectable(2000, 1, {})).toBe(true);
    expect(isMonthSelectable(2000, 12, {})).toBe(true);
  });

  it('does not let isDateDisabled close a month; only its days can be disabled', () => {
    expect(isMonthSelectable(2026, 9, { isDateDisabled: () => true })).toBe(true);
  });

  it('keeps the focused day in the picked month, shortened to the month end', () => {
    expect(monthFocusTarget('1990-12-17', 1985, 3, {})).toBe('1985-03-17');
    expect(monthFocusTarget('1990-12-31', 1991, 2, {})).toBe('1991-02-28');
    expect(monthFocusTarget('1990-12-31', 1992, 2, {})).toBe('1992-02-29');
  });

  it('clamps the focused day into min and max', () => {
    expect(monthFocusTarget('1990-12-05', 1950, 6, { min: '1950-06-15' })).toBe('1950-06-15');
    expect(monthFocusTarget('1990-12-30', 2026, 9, { max: '2026-09-24' })).toBe('2026-09-24');
  });
});

describe('year, month and day steps', () => {
  const range = { first: 1950, last: 2026 };

  it('opens the year step at the visible year, clamped into the range', () => {
    expect(openYears('1990-12-01', range)).toEqual({ name: 'years', year: 1990 });
    expect(openYears('1900-01-01', range)).toEqual({ name: 'years', year: 1950 });
  });

  it('leads wheel selection to the months and then back to the days of that month', () => {
    let step: CalendarStep = openYears('1990-12-01', range);
    step = selectYear(step, 1985, range);
    expect(step).toEqual({ name: 'years', year: 1985 });
    step = finishYears(step);
    expect(step).toEqual({ name: 'months', year: 1985 });
    // Picking a month hands over to the day grid of that month; the grid derives it from the step's year.
    expect(monthFocusTarget('1990-12-17', 1985, 3, {})).toBe('1985-03-17');
    expect(stepBack(step)).toEqual({ name: 'years', year: 1985 });
  });

  it('opens the months of a tapped year at once, without "Xong"', () => {
    expect(chooseYear({ name: 'years', year: 1990 }, 1985, range)).toEqual({ name: 'months', year: 1985 });
    // A year outside the range is clamped, as scrolling to it is.
    expect(chooseYear({ name: 'years', year: 1990 }, 2100, range)).toEqual({ name: 'months', year: 2026 });
  });

  it('ignores a second tap once the months are up, and a tap outside the wheel', () => {
    expect(chooseYear({ name: 'months', year: 1985 }, 1970, range)).toEqual({ name: 'months', year: 1985 });
    expect(chooseYear({ name: 'days' }, 1970, range)).toEqual({ name: 'days' });
  });

  it('goes back one step at a time and stays on the days at the top', () => {
    expect(stepBack({ name: 'months', year: 1985 })).toEqual({ name: 'years', year: 1985 });
    expect(stepBack({ name: 'years', year: 1985 })).toEqual({ name: 'days' });
    expect(stepBack({ name: 'days' })).toEqual({ name: 'days' });
  });

  it('ignores year changes and Done outside the step they belong to', () => {
    expect(selectYear({ name: 'days' }, 1985, range)).toEqual({ name: 'days' });
    expect(finishYears({ name: 'days' })).toEqual({ name: 'days' });
    expect(finishYears({ name: 'months', year: 1985 })).toEqual({ name: 'months', year: 1985 });
  });

  it('clamps a chosen year into the range', () => {
    expect(selectYear({ name: 'years', year: 1990 }, 1800, range)).toEqual({ name: 'years', year: 1950 });
    expect(selectYear({ name: 'years', year: 1990 }, 2100, range)).toEqual({ name: 'years', year: 2026 });
  });

  it('jumps "Năm hiện tại" to today and clamps it to the range', () => {
    const years = { name: 'years', year: 1990 } as const;
    expect(currentYearStep(years, '2026-10-29', range)).toEqual({ name: 'years', year: 2026 });
    expect(currentYearStep(years, '2040-01-01', range)).toEqual({ name: 'years', year: 2026 });
    expect(currentYearStep(years, '1900-01-01', range)).toEqual({ name: 'years', year: 1950 });
    expect(currentYearStep({ name: 'days' }, '2026-10-29', range)).toEqual({ name: 'days' });
  });
});

describe('month and year names', () => {
  it('names the months "Tháng 12" in Vietnamese and by Intl elsewhere', () => {
    expect(calendarMonthName(12, 'vi-VN')).toBe('Tháng 12');
    expect(calendarMonthName(1, 'vi')).toBe('Tháng 1');
    expect(calendarMonthName(12, 'en-GB')).toBe('December');
    expect(calendarMonthName(3, 'ko-KR')).toBe('3월');
  });

  it('writes the header pill as "Tháng 12 · 1990" with the month first in every locale', () => {
    expect(calendarMonthYearLabel('1990-12-17', 'vi-VN')).toBe('Tháng 12 · 1990');
    expect(calendarMonthYearLabel('1990-12-17', 'en-GB')).toBe('December · 1990');
    expect(calendarMonthYearLabel('1990-12-17', 'ko-KR')).toBe('12월 · 1990년');
  });
});
