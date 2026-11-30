import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { isWeb, styled, View, XStack, YStack } from 'tamagui';
import { useUiLocale, useUiText } from '../i18n';
import {
  addDays,
  addMonths,
  calendarMonthLabel,
  calendarMonthYearLabel,
  hoverPreview,
  isDateSelectable,
  monthGrid,
  moveCalendarFocus,
  sameMonth,
  spanDayRole,
  startOfMonth,
  todayIsoDate,
  toEpochDay,
  type CalendarDayRole,
  type CalendarSpan,
  type DateConstraints,
  type IsoDate,
  type Weekday,
} from '../lib/calendar';
import {
  calendarYearRange,
  calendarYears,
  chooseYear,
  currentYearStep,
  finishYears,
  monthFocusTarget,
  openYears,
  selectYear,
  stepBack,
  type CalendarStep,
} from '../lib/calendar-years';
import {
  CalendarMonthPill,
  CalendarMonthStep,
  CalendarNavButton,
  CalendarYearStep,
  type Focusable,
} from './calendar-steps';
import { filledInsetFocus, insetFocus } from './interaction-feedback';
import { Text } from './typography';

// Tamagui's Button always renders tabIndex 0; the roving tab stop needs a button frame that keeps the given one.
const CalendarDay = styled(View, {
  name: 'UICalendarDay',
  role: 'button',
  render: <button type="button" />,
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  maxWidth: 44,
  height: 40,
  padding: 0,
  borderRadius: '$field',
  borderWidth: 1,
  borderColor: 'transparent',
  backgroundColor: 'transparent',
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  variants: {
    compact: {
      true: {
        width: 'auto',
        maxWidth: '100%',
        height: '100%',
        minHeight: 24,
        maxHeight: 40,
        aspectRatio: 1,
        borderRadius: 999,
      },
    },
    selected: {
      true: {
        backgroundColor: '$primary',
        hoverStyle: { backgroundColor: '$primary' },
        focusVisibleStyle: filledInsetFocus,
      },
    },
    // A pending end cap of the hover preview: tinted and outlined, so it does not read as chosen.
    preview: {
      true: {
        backgroundColor: '$calendarPreviewEdgeThemed',
        borderColor: '$actionTextThemed',
        borderStyle: 'dashed',
        hoverStyle: { backgroundColor: '$calendarPreviewEdgeThemed' },
      },
    },
    today: { true: { borderWidth: 1, borderColor: '$primary' } },
    blocked: { true: { opacity: 0.45, hoverStyle: { backgroundColor: 'transparent' } } },
  } as const,
});

export type { CalendarDayRole } from '../lib/calendar';

export interface CalendarLabels {
  previousMonthLabel?: string;
  nextMonthLabel?: string;
}

interface CalendarGridProps extends DateConstraints, CalendarLabels {
  /** Any day in the visible month. */
  month: IsoDate;
  onMonthChange: (month: IsoDate) => void;
  /** The day that owns keyboard focus (roving tab stop). */
  focusedDate: IsoDate;
  onFocusedDateChange: (date: IsoDate) => void;
  dayRole: (date: IsoDate) => CalendarDayRole | null;
  /**
   * What pressing `date` would select, previewed while a mouse or pen rests on it (web only; touch keeps plain
   * presses). `null` keeps the plain hover highlight, as before a range's first press.
   */
  previewSpan?: (date: IsoDate) => CalendarSpan | null;
  onSelect: (date: IsoDate) => void;
  /**
   * Which of the day grid, the year wheel and the month grid is up. The picker holds it, so that Escape and the
   * system back button, which reach the picker and not the grid, can leave a step.
   */
  step: CalendarStep;
  onStepChange: Dispatch<SetStateAction<CalendarStep>>;
  weekStartsOn: Weekday;
  locale?: string;
  /** Moves keyboard focus into the grid on mount, e.g. right after the picker opens. */
  focusOnMount?: boolean;
  /** Drops the grid's own frame when the surface around it (the picker popover) already draws one. */
  bare?: boolean;
  /** Fits a dedicated short-viewport date step; only opt-in guided range callers use this density. */
  compact?: boolean;
}

type KeyEvent = { key: string; shiftKey: boolean; preventDefault: () => void; target?: unknown };

const utc = (date: IsoDate) => (toEpochDay(date) ?? 0) * 86_400_000;
const banded = (role: CalendarDayRole | null) => role === 'start' || role === 'middle' || role === 'end';

/** Mouse and pen hover; touch pointers (phones, touch web) never start a preview. */
export function isHoverPointer(event: unknown): boolean {
  const source = event as { pointerType?: unknown; nativeEvent?: { pointerType?: unknown } } | null;
  const type = source?.pointerType ?? source?.nativeEvent?.pointerType;
  return type === 'mouse' || type === 'pen';
}

/**
 * Intl formatters for civil dates (`YYYY-MM-DD`); UTC keeps the device zone from shifting the day. `month` is the
 * name of the day grid, "Tháng 9/2026" (`calendarMonthLabel`), and `monthYear` the pill that opens the year
 * choice, "Tháng 9 · 2026" (`calendarMonthYearLabel`). `short` is the locale's numeric day, month and year
 * (dd/MM/yyyy in Vietnamese), the format the date pickers show, so lists and tables use it too rather than
 * formatting a business date of their own.
 */
export function useCalendarFormat(locale?: string) {
  const uiLocale = useUiLocale();
  const tag = locale ?? uiLocale;
  return useMemo(() => {
    const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' });
    const full = new Intl.DateTimeFormat(tag, { dateStyle: 'full', timeZone: 'UTC' });
    const short = new Intl.DateTimeFormat(tag, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
    const dayMonth = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
    return {
      month: (date: IsoDate) => calendarMonthLabel(date, tag),
      monthYear: (date: IsoDate) => calendarMonthYearLabel(date, tag),
      weekday: (date: IsoDate) => weekday.format(utc(date)),
      full: (date: IsoDate) => full.format(utc(date)),
      short: (date: IsoDate) => short.format(utc(date)),
      dayMonth: (date: IsoDate) => dayMonth.format(utc(date)),
    };
  }, [tag]);
}

/**
 * Month grid of day buttons. On web one day is the tab stop and arrow, Home/End and PageUp/PageDown keys
 * move it (WAI-ARIA date picker keys); on native every day is a plain pressable button.
 *
 * The header title is a pill, "Tháng 12 · 1990", that leads away from the days: to a year wheel (`min` to `max`),
 * then, once the year is set, to the twelve months of that year, and back to the days of the month picked. The
 * month arrows beside the pill turn one month at a time.
 */
export function CalendarGrid({
  month,
  onMonthChange,
  focusedDate,
  onFocusedDateChange,
  dayRole,
  previewSpan,
  onSelect,
  step,
  onStepChange,
  weekStartsOn,
  locale,
  focusOnMount = false,
  previousMonthLabel,
  nextMonthLabel,
  bare = false,
  compact = false,
  ...constraints
}: CalendarGridProps) {
  const t = useUiText();
  const format = useCalendarFormat(locale);
  const days = useRef(new Map<IsoDate, Focusable>());
  const pill = useRef<Focusable>(null);
  const moveFocus = useRef(focusOnMount);
  // The step the calendar was last on away from the days: the way back from the wheel lands on the pill.
  const leftStep = useRef<CalendarStep['name']>('days');
  const [hovered, setHovered] = useState<IsoDate | null>(null);
  const today = todayIsoDate();
  const first = startOfMonth(month);
  const weeks = monthGrid(month, weekStartsOn).filter(
    (week) => !compact || week.some((date) => sameMonth(date, first)) || week.includes(focusedDate),
  );
  const { min, max } = constraints;
  const previousDisabled = Boolean(min && addDays(first, -1) < min);
  const nextDisabled = Boolean(max && startOfMonth(addMonths(first, 1)) > max);
  const preview = hoverPreview(hovered, constraints, previewSpan);
  const range = calendarYearRange(constraints, today, first);
  const years = useMemo(() => calendarYears({ first: range.first, last: range.last }), [range.first, range.last]);

  useEffect(() => {
    if (step.name !== 'days') {
      leftStep.current = step.name;
      return;
    }
    // Whoever leaves the wheel (the chevron, Escape, the system back button), focus returns to the pill that opened it.
    if (leftStep.current === 'years') pill.current?.focus?.({ preventScroll: true });
    else if (moveFocus.current) days.current.get(focusedDate)?.focus?.({ preventScroll: true });
    leftStep.current = 'days';
    moveFocus.current = false;
  }, [focusedDate, month, step.name]);

  const focus = (date: IsoDate) => {
    moveFocus.current = true;
    onFocusedDateChange(date);
    if (!sameMonth(date, month)) onMonthChange(startOfMonth(date));
  };
  const onKeyDown = (event: KeyEvent) => {
    // The year wheel and the month cells keep their own keys.
    if (step.name !== 'days') return;
    const next = moveCalendarFocus(focusedDate, event.key, {
      ...constraints,
      shiftKey: event.shiftKey,
      weekStartsOn,
    });
    if (next === null) return;
    event.preventDefault();
    focus(next);
  };
  const turnMonth = (direction: number) => {
    const target = addMonths(first, direction);
    onMonthChange(target);
    onFocusedDateChange(addMonths(focusedDate, direction));
  };
  const pickMonth = (picked: number) => {
    if (step.name !== 'months') return;
    const target = monthFocusTarget(focusedDate, step.year, picked, constraints);
    moveFocus.current = true;
    onMonthChange(startOfMonth(target));
    onFocusedDateChange(target);
    onStepChange({ name: 'days' });
  };
  const monthControl = (direction: -1 | 1) => (
    <CalendarNavButton
      direction={direction === -1 ? 'previous' : 'next'}
      label={direction === -1 ? (previousMonthLabel ?? t('Xem tháng trước')) : (nextMonthLabel ?? t('Xem tháng sau'))}
      disabled={direction === -1 ? previousDisabled : nextDisabled}
      compact={compact}
      onPress={() => turnMonth(direction)}
    />
  );

  return (
    <YStack
      gap={compact ? '$xs' : '$sm'}
      flex={compact ? 1 : undefined}
      minHeight={compact ? 0 : undefined}
      maxHeight={compact ? 280 : undefined}
      {...(bare
        ? {}
        : {
            padding: compact ? '$sm' : '$md',
            borderWidth: 1,
            borderColor: '$borderColor',
            borderRadius: '$radius.surface',
          })}
      backgroundColor={bare ? 'transparent' : '$background'}
      {...(isWeb ? { onKeyDown } : {})}
    >
      {step.name === 'years' && (
        <CalendarYearStep
          years={years}
          year={step.year}
          onYearChange={(picked) => onStepChange((current) => selectYear(current, picked, range))}
          onYearChoose={(picked) => onStepChange((current) => chooseYear(current, picked, range))}
          onBack={() => onStepChange(stepBack)}
          onCurrentYear={() => onStepChange((current) => currentYearStep(current, today, range))}
          onDone={() => onStepChange(finishYears)}
          compact={compact}
          autoFocus
        />
      )}
      {step.name === 'months' && (
        <CalendarMonthStep
          year={step.year}
          selectedMonth={Number(first.slice(0, 4)) === step.year ? Number(first.slice(5, 7)) : null}
          min={min}
          max={max}
          locale={locale}
          onBack={() => onStepChange(stepBack)}
          onPick={pickMonth}
          compact={compact}
          autoFocus
        />
      )}
      {step.name === 'days' && (
        <>
          <XStack alignItems="center" justifyContent="space-between" gap="$sm" flexShrink={0}>
            {monthControl(-1)}
            <XStack flex={1} alignItems="center" justifyContent="center" minWidth={0}>
              <CalendarMonthPill
                ref={(node) => {
                  pill.current = node;
                }}
                text={format.monthYear(first)}
                label={`${t('Chọn năm và tháng')}: ${format.monthYear(first)}`}
                compact={compact}
                onPress={() => onStepChange(openYears(first, range))}
              />
            </XStack>
            {monthControl(1)}
          </XStack>
          <YStack
            role="group"
            aria-label={format.month(first)}
            gap={compact ? 0 : 2}
            flex={compact ? 1 : undefined}
            minHeight={compact ? 0 : undefined}
            {...(isWeb ? { onPointerLeave: () => setHovered(null) } : {})}
          >
            <XStack aria-hidden flexShrink={0}>
              {weeks[0]?.map((date) => (
                <YStack key={date} flex={1} alignItems="center" paddingVertical={compact ? 0 : '$xs'}>
                  <Text variant="caption" lineHeight={compact ? 16 : undefined} muted>
                    {format.weekday(date)}
                  </Text>
                </YStack>
              ))}
            </XStack>
            {weeks.map((week) => (
              <XStack
                key={week[0]}
                flex={compact ? 1 : undefined}
                minHeight={compact ? 24 : undefined}
                maxHeight={compact ? 40 : undefined}
              >
                {week.map((date) => {
                  const role = dayRole(date);
                  const selectable = isDateSelectable(date, constraints);
                  // While previewing, the grid draws what the press would leave: the span's shape, with chosen days
                  // that stay chosen (the anchor) solid and the rest tinted. Disabled days keep their blocked look.
                  const shape = preview ? spanDayRole(date, preview) : role;
                  const edge = shape === 'single' || shape === 'start' || shape === 'end';
                  const solid = edge && (!preview || (role !== null && role !== 'middle'));
                  const blocked = !selectable && (preview !== null || role === null);
                  // A day of the neighbouring month stays pressable but fades, so the month on show reads at a glance.
                  const outside = !sameMonth(date, first) && shape === null;
                  const radius = compact ? 999 : '$field';
                  return (
                    <YStack
                      key={date}
                      flex={1}
                      alignItems="center"
                      backgroundColor={
                        banded(shape) ? (preview ? '$calendarPreviewBandThemed' : '$subtle') : 'transparent'
                      }
                      borderTopLeftRadius={shape === 'start' ? radius : 0}
                      borderBottomLeftRadius={shape === 'start' ? radius : 0}
                      borderTopRightRadius={shape === 'end' ? radius : 0}
                      borderBottomRightRadius={shape === 'end' ? radius : 0}
                    >
                      <CalendarDay
                        compact={compact}
                        ref={(node: Focusable) => {
                          if (node) days.current.set(date, node);
                          else days.current.delete(date);
                        }}
                        selected={solid}
                        preview={edge && !solid}
                        blocked={blocked}
                        today={date === today && !edge}
                        disabled={!selectable}
                        aria-label={format.full(date)}
                        aria-current={date === today ? 'date' : undefined}
                        aria-pressed={role !== null}
                        {...(isWeb ? { tabIndex: date === focusedDate ? 0 : -1 } : {})}
                        {...(!isWeb ? { accessibilityState: { selected: role !== null, disabled: !selectable } } : {})}
                        {...(isWeb && previewSpan
                          ? { onPointerEnter: (event: unknown) => isHoverPointer(event) && setHovered(date) }
                          : {})}
                        onPress={
                          selectable
                            ? () => {
                                focus(date);
                                onSelect(date);
                              }
                            : undefined
                        }
                      >
                        <Text
                          fontSize={14}
                          lineHeight={20}
                          fontWeight={edge ? '600' : '400'}
                          color={solid ? '$primaryForeground' : outside ? '$muted' : '$color'}
                          opacity={outside ? 0.6 : 1}
                          textDecorationLine={blocked ? 'line-through' : 'none'}
                        >
                          {Number(date.slice(8))}
                        </Text>
                      </CalendarDay>
                    </YStack>
                  );
                })}
              </XStack>
            ))}
          </YStack>
        </>
      )}
    </YStack>
  );
}
