import { useEffect, useRef } from 'react';
import { Button as TamaguiButton, isWeb, styled, XStack, YStack } from 'tamagui';
import { ChevronDown, ChevronLeft, ChevronRight } from '../icons';
import { useUiLocale, useUiText } from '../i18n';
import { calendarMonthName, type DateConstraints } from '../lib/calendar';
import { isMonthSelectable } from '../lib/calendar-years';
import { Button } from './button';
import { disabledTouch, filledInsetFocus, insetFocus } from './interaction-feedback';
import { Text } from './typography';
import { YearWheel } from './year-wheel';

export type Focusable = { focus?: (options?: { preventScroll?: boolean }) => void } | null;

// Tamagui's Button always renders tabIndex 0 and the compact grid needs a smaller frame than `Button`'s.
const CalendarNavControl = styled(TamaguiButton, {
  name: 'UICalendarMonthControl',
  unstyled: true,
  width: 32,
  minWidth: 32,
  height: 32,
  minHeight: 32,
  padding: 0,
  borderRadius: '$field',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: 'transparent',
  focusVisibleStyle: insetFocus,
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.8 },
  disabledStyle: { opacity: 0.4, ...disabledTouch },
});

/** A chevron at either end of a calendar header: the month arrows, and the way back out of a step. */
export function CalendarNavButton({
  direction,
  label,
  disabled,
  compact = false,
  onPress,
}: {
  direction: 'previous' | 'next';
  label: string;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  const Icon = direction === 'previous' ? ChevronLeft : ChevronRight;
  return compact ? (
    <CalendarNavControl type="button" aria-label={label} disabled={disabled} onPress={onPress}>
      <Icon size={18} color="$actionTextThemed" />
    </CalendarNavControl>
  ) : (
    <Button intent="ghost" iconOnly aria-label={label} disabled={disabled} onPress={onPress}>
      <Icon size={18} color="$actionTextThemed" />
    </Button>
  );
}

const CalendarPill = styled(TamaguiButton, {
  name: 'UICalendarPill',
  unstyled: true,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '$xs',
  flexShrink: 1,
  minWidth: 0,
  height: 40,
  paddingHorizontal: '$md',
  borderRadius: 999,
  backgroundColor: '$subtle',
  focusVisibleStyle: insetFocus,
  hoverStyle: { opacity: 0.85 },
  pressStyle: { opacity: 0.75 },
  variants: { compact: { true: { height: 32, paddingHorizontal: '$sm' } } } as const,
});

/** The day grid's title, "Tháng 12 · 1990 ⌄": pressing it opens the year choice. */
export function CalendarMonthPill({
  text,
  label,
  compact = false,
  ref,
  onPress,
}: {
  text: string;
  label: string;
  compact?: boolean;
  ref?: (node: Focusable) => void;
  onPress: () => void;
}) {
  return (
    <CalendarPill ref={ref} type="button" compact={compact} aria-label={label} onPress={onPress}>
      <Text
        variant="label"
        aria-live="polite"
        textTransform="capitalize"
        numberOfLines={1}
        flexShrink={1}
        color="$actionTextThemed"
      >
        {text}
      </Text>
      <ChevronDown size={16} color="$actionTextThemed" />
    </CalendarPill>
  );
}

/** Back chevron, a centred title and a spacer as wide as the chevron, so the title sits in the middle. */
function StepHeader({
  title,
  backLabel,
  compact,
  onBack,
}: {
  title: string;
  backLabel: string;
  compact: boolean;
  onBack: () => void;
}) {
  return (
    <XStack alignItems="center" justifyContent="space-between" gap="$sm" flexShrink={0}>
      <CalendarNavButton direction="previous" label={backLabel} compact={compact} onPress={onBack} />
      <Text variant="label" fontSize={16} fontWeight="700" flex={1} textAlign="center" numberOfLines={1}>
        {title}
      </Text>
      <YStack width={compact ? 32 : '$button'} flexShrink={0} />
    </XStack>
  );
}

export interface CalendarYearStepProps {
  /** The years to scroll through, oldest first. */
  years: readonly number[];
  /** The year in the wheel's band. */
  year: number;
  onYearChange: (year: number) => void;
  /** A tap on a year, or Enter/Space on the wheel: that year is chosen and the months open. */
  onYearChoose: (year: number) => void;
  /** Back to the day grid. */
  onBack: () => void;
  /** "Năm hiện tại": the caller moves the wheel to today's year. */
  onCurrentYear: () => void;
  /** "Xong": on to the months of `year`. */
  onDone: () => void;
  compact?: boolean;
  /** Moves keyboard focus onto the wheel, as the step opens. */
  autoFocus?: boolean;
}

/** The year step: a scroll wheel with the chosen year in a band, "Năm hiện tại" and "Xong" under it. */
export function CalendarYearStep({
  years,
  year,
  onYearChange,
  onYearChoose,
  onBack,
  onCurrentYear,
  onDone,
  compact = false,
  autoFocus = false,
}: CalendarYearStepProps) {
  const t = useUiText();
  return (
    <YStack gap={compact ? '$xs' : '$sm'} flexShrink={0}>
      <StepHeader title={t('Chọn năm')} backLabel={t('Quay lại lịch')} compact={compact} onBack={onBack} />
      <YearWheel
        years={years}
        value={year}
        onValueChange={onYearChange}
        onChoose={onYearChoose}
        label={t('Danh sách năm')}
        rows={compact ? 5 : 7}
        autoFocus={autoFocus}
      />
      <XStack
        alignItems="center"
        justifyContent="space-between"
        gap="$sm"
        paddingTop={compact ? '$xs' : '$sm'}
        borderTopWidth={1}
        borderTopColor="$borderColor"
      >
        <Button intent="ghost" onPress={onCurrentYear}>
          {t('Năm hiện tại')}
        </Button>
        <Button intent="primary" onPress={onDone}>
          {t('Xong')}
        </Button>
      </XStack>
    </YStack>
  );
}

const CalendarMonthCell = styled(TamaguiButton, {
  name: 'UICalendarMonthCell',
  unstyled: true,
  flex: 1,
  minWidth: 0,
  height: 56,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: '$xs',
  borderRadius: '$field',
  borderWidth: 1,
  borderColor: 'transparent',
  backgroundColor: 'transparent',
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  disabledStyle: { opacity: 0.4, ...disabledTouch },
  variants: {
    compact: { true: { height: 'auto', alignSelf: 'stretch', minHeight: 28 } },
    selected: {
      true: {
        backgroundColor: '$primary',
        hoverStyle: { backgroundColor: '$primary' },
        focusVisibleStyle: filledInsetFocus,
      },
    },
  } as const,
});

export interface CalendarMonthStepProps extends Pick<DateConstraints, 'min' | 'max'> {
  /** The year whose months are listed; it is the step's title. */
  year: number;
  /** The month (1-12) the calendar shows now, when it lies in `year`. */
  selectedMonth: number | null;
  locale?: string;
  /** Back to the year wheel. */
  onBack: () => void;
  onPick: (month: number) => void;
  compact?: boolean;
  /** Moves keyboard focus onto the shown (else first available) month, as the step opens. */
  autoFocus?: boolean;
}

/** The month step: twelve names in three columns; months wholly outside min and max are disabled. */
export function CalendarMonthStep({
  year,
  selectedMonth,
  min,
  max,
  locale,
  onBack,
  onPick,
  compact = false,
  autoFocus = false,
}: CalendarMonthStepProps) {
  const t = useUiText();
  const uiLocale = useUiLocale();
  const tag = locale ?? uiLocale;
  const available = (month: number) => isMonthSelectable(year, month, { min, max });
  const start =
    selectedMonth !== null && available(selectedMonth)
      ? selectedMonth
      : Array.from({ length: 12 }, (_, index) => index + 1).find(available);
  const entry = useRef<Focusable>(null);
  useEffect(() => {
    if (autoFocus) entry.current?.focus?.({ preventScroll: true });
  }, [autoFocus]);
  return (
    <YStack gap={compact ? '$xs' : '$sm'} flex={compact ? 1 : undefined} minHeight={compact ? 0 : undefined}>
      <StepHeader title={String(year)} backLabel={t('Chọn lại năm')} compact={compact} onBack={onBack} />
      <YStack gap="$sm" flex={compact ? 1 : undefined} minHeight={compact ? 0 : undefined}>
        {[0, 1, 2, 3].map((row) => (
          <XStack key={row} gap="$sm" flex={compact ? 1 : undefined}>
            {[1, 2, 3].map((column) => {
              const month = row * 3 + column;
              const selected = month === selectedMonth;
              const enabled = available(month);
              const name = calendarMonthName(month, tag);
              return (
                <CalendarMonthCell
                  key={month}
                  ref={(node: Focusable) => {
                    if (month === start) entry.current = node;
                  }}
                  type="button"
                  compact={compact}
                  selected={selected}
                  disabled={!enabled}
                  aria-label={`${name} ${year}`}
                  aria-pressed={selected}
                  {...(!isWeb ? { accessibilityState: { selected, disabled: !enabled } } : {})}
                  onPress={() => onPick(month)}
                >
                  <Text
                    fontSize={16}
                    fontWeight={selected ? '600' : '400'}
                    color={selected ? '$primaryForeground' : '$color'}
                    numberOfLines={1}
                  >
                    {name}
                  </Text>
                </CalendarMonthCell>
              );
            })}
          </XStack>
        ))}
      </YStack>
    </YStack>
  );
}
