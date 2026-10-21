import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { uiConfig } from '../config';
import { DatePicker, DateRangePicker, UIProvider } from '../index';
import {
  addDays,
  addMonths,
  calendarMonthLabel,
  daysBetween,
  hoverPreview,
  isDateSelectable,
  isIsoDate,
  latestStart,
  monthGrid,
  moveCalendarFocus,
  rangePress,
  spanDayRole,
  todayIsoDate,
  type CalendarSpan,
  type DateConstraints,
  type IsoDate,
} from '../lib/calendar';
import { calendarYears, type CalendarStep } from '../lib/calendar-years';
import { CalendarGrid, isHoverPointer } from './calendar-grid';
import { CalendarMonthStep, CalendarYearStep } from './calendar-steps';

const render = (element: ReturnType<typeof createElement>) =>
  renderToStaticMarkup(createElement(UIProvider, null, element));
const dayButton = (markup: string, label: string) =>
  new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`).exec(markup)?.[0] ?? '';

describe('calendar dates', () => {
  it('accepts only real ISO civil dates', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-9-1')).toBe(false);
    expect(isIsoDate(20260901)).toBe(false);
  });

  it('names the month as "Tháng 9/2026", capitalised in every locale (R5-10)', () => {
    expect(calendarMonthLabel('2026-09-17', 'vi')).toBe('Tháng 9/2026');
    expect(calendarMonthLabel('2026-12-01', 'vi-VN')).toBe('Tháng 12/2026');
    expect(calendarMonthLabel('2026-09-17', 'en')).toBe('September 2026');
    expect(calendarMonthLabel('2026-09-17', 'ko')).toBe('2026년 9월');
  });

  it('adds days and months across boundaries and clamps to the month end', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
    expect(daysBetween('2026-09-25', '2026-10-02')).toBe(7);
  });

  it('builds six Monday-first weeks around the month', () => {
    const weeks = monthGrid('2026-09-17', 1);
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0]?.[0]).toBe('2026-08-31');
    expect(weeks[0]?.[1]).toBe('2026-09-01');
    expect(monthGrid('2026-09-17', 0)[0]?.[0]).toBe('2026-08-30');
  });

  it('honours inclusive bounds and disabled dates', () => {
    const constraints = {
      min: '2026-09-10',
      max: '2026-09-20',
      isDateDisabled: (date: string) => date === '2026-09-15',
    };
    expect(isDateSelectable('2026-09-10', constraints)).toBe(true);
    expect(isDateSelectable('2026-09-09', constraints)).toBe(false);
    expect(isDateSelectable('2026-09-21', constraints)).toBe(false);
    expect(isDateSelectable('2026-09-15', constraints)).toBe(false);
  });

  it('moves keyboard focus by day, week, week edge, month and year within the bounds', () => {
    const move = (key: string, shiftKey = false) =>
      moveCalendarFocus('2026-09-16', key, { weekStartsOn: 1, shiftKey, max: '2027-06-30' });
    expect(move('ArrowRight')).toBe('2026-09-17');
    expect(move('ArrowUp')).toBe('2026-09-09');
    expect(move('Home')).toBe('2026-09-14');
    expect(move('End')).toBe('2026-09-20');
    expect(move('PageUp')).toBe('2026-08-16');
    expect(move('PageDown', true)).toBe('2027-06-30');
    expect(move('Tab')).toBeNull();
  });

  it('ends a range start at maxStart, never past max (the end runs to max)', () => {
    expect(latestStart(undefined, undefined)).toBeUndefined();
    expect(latestStart('2026-12-31', undefined)).toBe('2026-12-31');
    expect(latestStart(undefined, '2026-09-17')).toBe('2026-09-17');
    expect(latestStart('2026-12-31', '2026-09-17')).toBe('2026-09-17');
    expect(latestStart('2026-09-10', '2026-09-17')).toBe('2026-09-10');
  });

  it('reads today from the device calendar day', () => {
    expect(todayIsoDate(new Date(2026, 8, 5, 23, 59))).toBe('2026-09-05');
  });
});

describe('range hover preview', () => {
  // The popover range picker's rule: once a start is pending, a press ends the range or starts it over.
  const popoverPreview =
    (pending: IsoDate | null, allowSameDay = true) =>
    (date: IsoDate): CalendarSpan | null => {
      if (!pending) return null;
      const next = rangePress(pending, date, allowSameDay);
      return { start: next.start, end: next.end ?? next.start };
    };
  const roles = (span: CalendarSpan | null, days: IsoDate[]) =>
    days.map((day) => (span ? spanDayRole(day, span) : null));

  it('previews start → hovered day with the chosen range shape once the start is pressed', () => {
    const constraints: DateConstraints = {};
    expect(hoverPreview('2026-09-17', constraints, popoverPreview(null))).toBeNull();
    const preview = hoverPreview('2026-09-17', constraints, popoverPreview('2026-09-14'));
    expect(preview).toEqual({ start: '2026-09-14', end: '2026-09-17' });
    expect(roles(preview, ['2026-09-13', '2026-09-14', '2026-09-15', '2026-09-17', '2026-09-18'])).toEqual([
      null,
      'start',
      'middle',
      'end',
      null,
    ]);
    expect(hoverPreview('2026-09-14', constraints, popoverPreview('2026-09-14'))).toEqual({
      start: '2026-09-14',
      end: '2026-09-14',
    });
  });

  it('previews a day before the start, or the start of a two-day range, as a fresh start like a press', () => {
    expect(rangePress('2026-09-14', '2026-09-10', true)).toEqual({ start: '2026-09-10', end: null });
    expect(rangePress('2026-09-14', '2026-09-14', false)).toEqual({ start: '2026-09-14', end: null });
    expect(rangePress('2026-09-14', '2026-09-16', false)).toEqual({ start: '2026-09-14', end: '2026-09-16' });
    expect(rangePress(null, '2026-09-16', true)).toEqual({ start: '2026-09-16', end: null });
    const before = hoverPreview('2026-09-10', {}, popoverPreview('2026-09-14'));
    expect(before).toEqual({ start: '2026-09-10', end: '2026-09-10' });
    expect(roles(before, ['2026-09-10', '2026-09-14'])).toEqual(['single', null]);
  });

  it('never previews from a disabled or out-of-bounds day and keeps disabled days a press would span', () => {
    const constraints: DateConstraints = {
      min: '2026-09-10',
      max: '2026-09-20',
      isDateDisabled: (date) => date === '2026-09-16',
    };
    const outcome = popoverPreview('2026-09-14');
    expect(hoverPreview('2026-09-16', constraints, outcome)).toBeNull();
    expect(hoverPreview('2026-09-21', constraints, outcome)).toBeNull();
    expect(hoverPreview('2026-09-09', constraints, outcome)).toBeNull();
    // A press on the 18th selects 14→18, so the preview spans the disabled 16th too; the grid keeps it blocked.
    expect(hoverPreview('2026-09-18', constraints, outcome)).toEqual({ start: '2026-09-14', end: '2026-09-18' });
    // The guided picker disables days before its start while the end is chosen, so they preview nothing.
    const guided: DateConstraints = { isDateDisabled: (date) => date < '2026-09-14' };
    expect(hoverPreview('2026-09-12', guided, (date) => ({ start: '2026-09-14', end: date }))).toBeNull();
  });

  it('clears the preview when the pointer leaves the grid and ignores touch pointers', () => {
    expect(hoverPreview(null, {}, popoverPreview('2026-09-14'))).toBeNull();
    expect(isHoverPointer({ pointerType: 'mouse' })).toBe(true);
    expect(isHoverPointer({ nativeEvent: { pointerType: 'pen' } })).toBe(true);
    expect(isHoverPointer({ pointerType: 'touch' })).toBe(false);
    expect(isHoverPointer(null)).toBe(false);
  });

  it('tints the preview with themed band and cap colours in light and dark', () => {
    for (const name of ['light', 'dark'] as const) {
      const theme = uiConfig.themes[name];
      expect(theme.calendarPreviewBandThemed.val).not.toBe(theme.subtle.val);
      expect(theme.calendarPreviewEdgeThemed.val).not.toBe(theme.primary.val);
      expect(theme.calendarPreviewBandThemed.val).not.toBe(theme.calendarPreviewEdgeThemed.val);
    }
  });
});

describe('date pickers', () => {
  it('keeps every civil day in a compact month while removing its wholly trailing filler week', () => {
    const props = {
      label: 'Stay',
      value: { start: '2026-10-01', end: '2026-10-02' },
      onValueChange: () => {},
      locale: 'en-GB',
      guidedSelection: { startPrompt: 'Choose check-in', endPrompt: 'Choose check-out', completePrompt: 'Edit dates' },
    };
    const compact = render(
      createElement(DateRangePicker, { ...props, guidedSelection: { ...props.guidedSelection, compact: true } }),
    );
    expect(dayButton(compact, 'Thursday, 1 October 2026')).not.toBe('');
    expect(dayButton(compact, 'Saturday, 31 October 2026')).not.toBe('');
    expect(dayButton(compact, 'Monday, 2 November 2026')).toBe('');
    expect(dayButton(render(createElement(DateRangePicker, props)), 'Monday, 2 November 2026')).not.toBe('');
    const sixWeeks = render(
      createElement(DateRangePicker, {
        ...props,
        value: { start: '2026-11-01', end: '2026-11-02' },
        guidedSelection: { ...props.guidedSelection, compact: true },
      }),
    );
    expect(dayButton(sixWeeks, 'Sunday, 1 November 2026')).not.toBe('');
    expect(dayButton(sixWeeks, 'Monday, 30 November 2026')).not.toBe('');
  });

  it('exposes the guided range immediately, with separate endpoints and the first instruction', () => {
    const markup = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: null,
        onValueChange: () => {},
        min: '2026-09-10',
        max: '2026-09-30',
        locale: 'en-GB',
        selectionLabels: { start: 'Check-in', end: 'Check-out', reset: 'Reset' },
        guidedSelection: {
          startPrompt: 'Choose check-in',
          endPrompt: 'Choose check-out',
          completePrompt: 'Edit dates',
        },
      }),
    );
    expect(markup).toContain('Choose check-in');
    expect(markup).toContain('aria-label="Check-in"');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*aria-label="Check-out"/);
    expect(markup).toContain('September 2026');
    expect(markup).not.toContain('popover="manual"');
  });

  it('keeps a completed guided range visible and each endpoint available to edit', () => {
    const markup = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: { start: '2026-09-14', end: '2026-09-17' },
        onValueChange: () => {},
        locale: 'en-GB',
        selectionLabels: { start: 'Check-in', end: 'Check-out', reset: 'Reset' },
        guidedSelection: {
          startPrompt: 'Choose check-in',
          endPrompt: 'Choose check-out',
          completePrompt: 'Edit dates',
        },
      }),
    );
    expect(markup).toContain('Edit dates');
    expect(markup).toContain('aria-label="Check-in: 14/09/2026"');
    expect(markup).toContain('aria-label="Check-out: 17/09/2026"');
    expect(dayButton(markup, 'Monday, 14 September 2026')).toContain('aria-pressed="true"');
    expect(dayButton(markup, 'Thursday, 17 September 2026')).toContain('aria-pressed="true"');
  });

  it('attaches validation to single and guided date controls without losing selected-value descriptions', () => {
    const single = render(
      createElement(DatePicker, {
        id: 'birthday',
        label: 'Birthday',
        value: '1990-05-12',
        onValueChange: () => {},
        invalid: true,
        describedBy: 'birthday-error',
      }),
    );
    expect(single).toContain('aria-invalid="true"');
    expect(single).toContain('aria-describedby="birthday-error birthday-value"');
    const range = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: null,
        onValueChange: () => {},
        invalid: true,
        describedBy: 'stay-error',
        guidedSelection: {
          startPrompt: 'Choose check-in',
          endPrompt: 'Choose check-out',
          completePrompt: 'Edit dates',
        },
      }),
    );
    expect(range.match(/aria-describedby="stay-error"/g)).toHaveLength(3);
    expect(range.match(/aria-invalid="true"/g)).toHaveLength(3);
  });

  it('never describes a reversed or disallowed same-day guided range as completed', () => {
    const props = {
      label: 'Stay',
      onValueChange: () => {},
      guidedSelection: {
        startPrompt: 'Choose check-in',
        endPrompt: 'Choose check-out',
        completePrompt: 'Dates complete',
      },
    };
    for (const value of [
      { start: '2026-09-17', end: '2026-09-14' },
      { start: '2026-09-17', end: '2026-09-17' },
    ]) {
      const markup = render(createElement(DateRangePicker, { ...props, value, allowSameDay: false }));
      expect(markup).toContain('Choose check-in');
      expect(markup).not.toContain('Dates complete');
    }
    const sameDay = render(
      createElement(DateRangePicker, { ...props, value: { start: '2026-09-17', end: '2026-09-17' } }),
    );
    expect(sameDay).toContain('Dates complete');
  });

  it('shows the placeholder and a closed trigger until opened', () => {
    const markup = render(
      createElement(DatePicker, { label: 'Check-in', placeholder: 'Pick a day', value: null, onValueChange: () => {} }),
    );
    expect(markup).toContain('Pick a day');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain('aria-pressed');
  });

  it('marks the chosen day, blocks out-of-bound days and keeps one tab stop', () => {
    const markup = render(
      createElement(DatePicker, {
        label: 'Check-in',
        value: '2026-09-16',
        onValueChange: () => {},
        min: '2026-09-10',
        isDateDisabled: (date: string) => date === '2026-09-18',
        locale: 'en-GB',
        defaultOpen: true,
      }),
    );
    expect(markup).toContain('September 2026');
    expect(markup).toContain('aria-label="Check-in: 16/09/2026"');
    const chosen = dayButton(markup, 'Wednesday, 16 September 2026');
    expect(chosen).toContain('aria-pressed="true"');
    expect(chosen).toContain('tabindex="0"');
    expect(dayButton(markup, 'Thursday, 17 September 2026')).toContain('tabindex="-1"');
    expect(dayButton(markup, 'Wednesday, 9 September 2026')).toContain('aria-disabled="true"');
    expect(dayButton(markup, 'Friday, 18 September 2026')).toContain('aria-disabled="true"');
    expect(markup).toContain('aria-label="Xem tháng trước"');
    expect(markup.match(/<button[^>]*September 2026[^>]*tabindex="0"/g)).toHaveLength(1);
  });

  it('titles the day grid with a tappable "month · year" pill that opens the year choice', () => {
    const markup = render(
      createElement(DatePicker, {
        label: 'Birth date',
        value: '1990-12-17',
        onValueChange: () => {},
        locale: 'en-GB',
        defaultOpen: true,
      }),
    );
    expect(markup).toMatch(/<button[^>]*aria-label="Chọn năm và tháng: December · 1990"[^>]*>/);
    expect(markup).toContain('December · 1990');
    expect(markup).toContain('aria-label="Xem tháng trước"');
    expect(markup).toContain('aria-label="Xem tháng sau"');
    // The group keeps naming the month for screen readers; the year choice is no longer a native <select>.
    expect(markup).toContain('aria-label="December 1990"');
    expect(markup).not.toContain('<select');
    expect(markup).not.toContain('<option');
  });

  it('gives every picker the pill, whatever the caller passes (no opt-in)', () => {
    const range = {
      label: 'Stay',
      value: { start: '2026-09-14', end: '2026-09-17' },
      onValueChange: () => {},
      locale: 'en-GB',
    };
    const guided = { startPrompt: 'Start', endPrompt: 'End', completePrompt: 'Done' };
    for (const markup of [
      render(createElement(DatePicker, { label: 'Day', value: null, onValueChange: () => {}, defaultOpen: true })),
      render(createElement(DateRangePicker, { ...range, defaultOpen: true })),
      render(createElement(DateRangePicker, { ...range, guidedSelection: guided })),
      render(createElement(DateRangePicker, { ...range, guidedSelection: { ...guided, compact: true } })),
    ])
      expect(markup).toMatch(/<button[^>]*aria-label="Chọn năm và tháng[^"]*"/);
    const named = render(createElement(DateRangePicker, { ...range, guidedSelection: guided }));
    expect(named).toContain('September · 2026');
  });

  it('opens every picker on the month of its value, not on today', () => {
    const range = {
      label: 'Stay',
      value: { start: '2026-05-05', end: '2026-05-09' },
      onValueChange: () => {},
      locale: 'en-GB',
    };
    const guided = { startPrompt: 'Start', endPrompt: 'End', completePrompt: 'Done' };
    for (const markup of [
      render(
        createElement(DatePicker, {
          label: 'Day',
          value: '2026-05-05',
          onValueChange: () => {},
          defaultOpen: true,
          locale: 'en-GB',
        }),
      ),
      render(createElement(DateRangePicker, { ...range, defaultOpen: true })),
      render(createElement(DateRangePicker, { ...range, guidedSelection: guided })),
      render(createElement(DateRangePicker, { ...range, guidedSelection: { ...guided, compact: true } })),
    ])
      expect(markup).toContain('aria-label="Chọn năm và tháng: May · 2026"');
  });

  it('no longer takes a yearNavigation flag, so no call site can forget the year choice', () => {
    const props = { label: 'Birth date', value: '1990-05-12', onValueChange: () => {}, defaultOpen: true };
    // @ts-expect-error the opt-in flag was removed; the year choice is always there
    createElement(DatePicker, { ...props, yearNavigation: true });
    expect(render(createElement(DatePicker, props))).toContain('Chọn năm và tháng');
  });

  it('shows the year step as a wheel from min to max with the visible year selected', () => {
    const markup = render(
      createElement(CalendarYearStep, {
        years: calendarYears({ first: 1950, last: 2026 }),
        year: 1990,
        onYearChange: () => {},
        onYearChoose: () => {},
        onBack: () => {},
        onCurrentYear: () => {},
        onDone: () => {},
      }),
    );
    expect(markup).toContain('Chọn năm');
    expect(markup).toMatch(/<button[^>]*aria-label="Quay lại lịch"/);
    expect(markup).toMatch(
      /role="listbox"[^>]*aria-label="Danh sách năm"|aria-label="Danh sách năm"[^>]*role="listbox"/,
    );
    expect(markup.match(/role="option"/g)).toHaveLength(77);
    expect(markup).toMatch(/<[^>]*role="option"[^>]*aria-selected="true"[^>]*>1990</);
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(markup).toMatch(/>1950</);
    expect(markup).toMatch(/>2026</);
    expect(markup).not.toMatch(/>1949</);
    expect(markup).not.toMatch(/>2027</);
    expect(markup).toContain('Năm hiện tại');
    expect(markup).toContain('Xong');
  });

  it('shows the month step as twelve month names, with those outside min and max disabled', () => {
    const markup = render(
      createElement(CalendarMonthStep, {
        year: 2026,
        selectedMonth: 9,
        min: '1950-06-15',
        max: '2026-09-24',
        locale: 'en-GB',
        onBack: () => {},
        onPick: () => {},
      }),
    );
    expect(markup).toContain('>2026<');
    expect(markup).toMatch(/<button[^>]*aria-label="Chọn lại năm"/);
    const month = (name: string) => new RegExp(`<button[^>]*aria-label="${name} 2026"[^>]*>`).exec(markup)?.[0] ?? '';
    // Closed months say so to assistive technology, like closed days; the class names alone do not count.
    const closed = (tag: string) => tag.includes('aria-disabled="true"');
    expect(markup.match(/aria-label="[A-Za-z]+ 2026"/g)).toHaveLength(12);
    expect(closed(month('January'))).toBe(false);
    expect(month('September')).toContain('aria-pressed="true"');
    expect(month('August')).toContain('aria-pressed="false"');
    for (const name of ['October', 'November', 'December']) expect(closed(month(name))).toBe(true);
    const early = render(
      createElement(CalendarMonthStep, {
        year: 1950,
        selectedMonth: null,
        min: '1950-06-15',
        locale: 'vi-VN',
        onBack: () => {},
        onPick: () => {},
      }),
    );
    const earlyMonth = (name: string) =>
      new RegExp(`<button[^>]*aria-label="${name} 1950"[^>]*>`).exec(early)?.[0] ?? '';
    expect(closed(earlyMonth('Tháng 5'))).toBe(true);
    expect(closed(earlyMonth('Tháng 6'))).toBe(false);
    expect(early).not.toContain('aria-pressed="true"');
  });

  it('highlights a range from start to end and summarizes the selected dates', () => {
    const markup = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: { start: '2026-09-14', end: '2026-09-17' },
        onValueChange: () => {},
        locale: 'en-GB',
        defaultOpen: true,
        previousMonthLabel: 'Earlier',
      }),
    );
    expect(markup).toContain('aria-label="Stay: 14/09/2026 – 17/09/2026"');
    for (const day of ['Monday, 14', 'Tuesday, 15', 'Wednesday, 16', 'Thursday, 17'])
      expect(dayButton(markup, `${day} September 2026`)).toContain('aria-pressed="true"');
    expect(dayButton(markup, 'Friday, 18 September 2026')).toContain('aria-pressed="false"');
    expect(markup).toContain('aria-label="Earlier"');
    expect(markup).toContain('14/09/2026 – 17/09/2026');
  });

  it('shows a complete range once when start and end boxes are labelled', () => {
    const range = { start: '2026-09-14', end: '2026-09-17' };
    const labels = { start: 'Check-in', end: 'Check-out', reset: 'Reset' };
    const markup = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: range,
        onValueChange: () => {},
        locale: 'en-GB',
        defaultOpen: true,
        selectionLabels: labels,
      }),
    );
    // The trigger names the range; inside the popover only the two boxes show the dates, without a summary line.
    const popover = markup.slice(markup.indexOf('popover="manual"'));
    expect(popover.split('14/09/2026').length - 1).toBe(1);
    expect(popover).not.toContain('14/09/2026 – 17/09/2026');
    const empty = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: null,
        onValueChange: () => {},
        defaultOpen: true,
        selectionLabels: labels,
      }),
    );
    expect(empty).toContain('Chọn ngày bắt đầu');
  });

  it('opens the calendar in a top-layer popover dialog, never inline in the page (R6-web-01)', () => {
    const single = render(
      createElement(DatePicker, { label: 'Ngày', value: '2026-09-14', onValueChange: () => {}, defaultOpen: true }),
    );
    expect(single).toMatch(/<div[^>]*popover="manual"[^>]*role="dialog"[^>]*aria-label="Ngày"/);
    expect(single.indexOf('popover="manual"')).toBeLessThan(single.indexOf('role="group"'));
    const range = render(
      createElement(DateRangePicker, {
        label: 'Lưu trú',
        value: { start: '2026-09-14', end: '2026-09-16' },
        onValueChange: () => {},
        defaultOpen: true,
      }),
    );
    expect(range).toMatch(/<div[^>]*popover="manual"[^>]*role="dialog"[^>]*aria-label="Lưu trú"/);
    const closed = render(createElement(DatePicker, { label: 'Ngày', value: '2026-09-14', onValueChange: () => {} }));
    expect(closed).not.toContain('popover=');
    expect(closed).not.toContain('role="group"');
  });

  it('limits only the start to maxStart while the start is being chosen', () => {
    const markup = render(
      createElement(DateRangePicker, {
        label: 'Stay',
        value: { start: '2026-09-14', end: '2026-09-16' },
        onValueChange: () => {},
        min: '2026-09-10',
        maxStart: '2026-09-17',
        isDateDisabled: (date: string) => date === '2026-09-12',
        locale: 'en-GB',
        defaultOpen: true,
      }),
    );
    expect(dayButton(markup, 'Thursday, 17 September 2026')).not.toContain('aria-disabled="true"');
    expect(dayButton(markup, 'Friday, 18 September 2026')).toContain('aria-disabled="true"');
    expect(dayButton(markup, 'Saturday, 12 September 2026')).toContain('aria-disabled="true"');
    expect(dayButton(markup, 'Wednesday, 9 September 2026')).toContain('aria-disabled="true"');
  });

  it('fades the days of the neighbouring months while keeping them pressable', () => {
    const markup = render(
      createElement(CalendarGrid, {
        month: '2026-10-01',
        onMonthChange: () => {},
        focusedDate: '2026-10-15',
        onFocusedDateChange: () => {},
        dayRole: (date: IsoDate) => (date === '2026-10-20' ? 'single' : null),
        onSelect: () => {},
        step: { name: 'days' },
        onStepChange: () => {},
        weekStartsOn: 1,
        locale: 'en-GB',
      }),
    );
    const day = (label: string) => new RegExp(`aria-label="${label}"[^>]*>(.*?)</button>`).exec(markup)?.[1] ?? '';
    const outside = day('Wednesday, 30 September 2026');
    expect(outside).toContain('_col-muted');
    expect(outside).toContain('_o-0--6');
    expect(dayButton(markup, 'Wednesday, 30 September 2026')).not.toContain('aria-disabled="true"');
    expect(day('Thursday, 1 October 2026')).toContain('_col-color');
    expect(day('Thursday, 1 October 2026')).not.toContain('_o-0');
    // A chosen day keeps its look wherever it falls.
    expect(day('Tuesday, 20 October 2026')).not.toContain('_col-muted');
  });

  it('offers the years and months of the calendar between its min and max, which a start bounds at maxStart', () => {
    // What a range picker hands its calendar while the start is chosen: min today, max = the earlier of max, maxStart.
    const calendar = (step: CalendarStep) =>
      render(
        createElement(CalendarGrid, {
          min: '2026-10-29',
          max: latestStart(undefined, '2027-02-20'),
          month: '2026-10-01',
          onMonthChange: () => {},
          focusedDate: '2026-10-29',
          onFocusedDateChange: () => {},
          dayRole: () => null,
          onSelect: () => {},
          step,
          onStepChange: () => {},
          weekStartsOn: 1,
          locale: 'en-GB',
        }),
      );
    const years = calendar({ name: 'years', year: 2026 });
    expect([...years.matchAll(/role="option"[^>]*>(\d{4})</g)].map((match) => match[1])).toEqual(['2026', '2027']);
    const months = calendar({ name: 'months', year: 2027 });
    for (const [name, enabled] of [
      ['January', true],
      ['February', true],
      ['March', false],
      ['December', false],
    ] as const)
      expect(dayButton(months, `${name} 2027`).includes('aria-disabled="true"')).toBe(!enabled);
  });

  it('stops the month arrows at maxStart while a start is chosen, in the popover and the guided picker', () => {
    const range = {
      label: 'Stay',
      value: { start: '2026-09-14', end: '2026-09-16' },
      onValueChange: () => {},
      min: '2026-09-10',
      locale: 'en-GB',
    };
    const guided = { startPrompt: 'Start', endPrompt: 'End', completePrompt: 'Done' };
    const next = (markup: string) => /<button[^>]*aria-label="Xem tháng sau"[^>]*>/.exec(markup)?.[0] ?? '';
    for (const open of [{ defaultOpen: true }, { guidedSelection: guided }]) {
      // maxStart falls in the month on show: nothing after it can start a stay.
      expect(next(render(createElement(DateRangePicker, { ...range, ...open, maxStart: '2026-09-17' })))).toContain(
        'aria-disabled="true"',
      );
      // maxStart in a later month leaves the arrow to turn there.
      expect(next(render(createElement(DateRangePicker, { ...range, ...open, maxStart: '2026-10-05' })))).not.toContain(
        'aria-disabled="true"',
      );
      // No maxStart, no max: the arrow is not bounded.
      expect(next(render(createElement(DateRangePicker, { ...range, ...open })))).not.toContain('aria-disabled="true"');
    }
  });
});
