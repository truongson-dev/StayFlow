import { useEffect, useRef, useState, type Ref } from 'react';
import { Button as TamaguiButton, isWeb, styled, XStack, YStack } from 'tamagui';
import { Calendar } from '../icons';
import { useUiText } from '../i18n';
import {
  addDays,
  clampDate,
  isIsoDate,
  latestStart,
  rangePress,
  spanDayRole,
  type DateConstraints,
  type IsoDate,
  type Weekday,
} from '../lib/calendar';
import { anchorCalendar } from '../lib/calendar-anchor';
import { Button } from './button';
import { PickerPopover } from './picker-popover';
import { CalendarGrid, useCalendarFormat, type CalendarDayRole, type CalendarLabels } from './calendar-grid';
import { Text } from './typography';
import { useCalendarAnchor } from './use-calendar-anchor';
import { useCalendarStep } from './use-calendar-step';
import { insetFocus } from './interaction-feedback';
import { useControlGeometry } from './control-density';
import { setControlRef, type FocusableControl } from './form-scope';

interface PickerBaseProps extends DateConstraints, CalendarLabels {
  /** Accessible name of the trigger and the calendar. */
  label: string;
  /**
   * Id of the trigger button, so a visible `<label for>` (`DateField`) names it. The label then replaces the
   * trigger's own name, so the chosen date is attached as its description (`<id>-value`).
   */
  id?: string;
  /** The trigger button, e.g. for a `FieldGroup control`. */
  ref?: Ref<FocusableControl>;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Defaults to Monday, the Vietnamese convention. */
  weekStartsOn?: Weekday;
  /** Intl locale for month, weekday and date text; defaults to the active UI language. */
  locale?: string;
  /** Trigger text for a chosen date; defaults to the locale's short date. */
  formatDate?: (date: IsoDate) => string;
  /**
   * Starts expanded. The calendar opens in a popover over the page (web: under its trigger in the browser top
   * layer; native: a modal sheet), never inline, so it does not push the layout.
   */
  defaultOpen?: boolean;
}

export interface DatePickerProps extends PickerBaseProps {
  /** Borderless date heading for calendar toolbars; form fields keep the default. */
  appearance?: 'field' | 'toolbar';
  value: IsoDate | null;
  onValueChange: (value: IsoDate) => void;
}

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

export interface DateRangePickerProps extends PickerBaseProps {
  value: DateRange | null;
  onValueChange: (value: DateRange) => void;
  /**
   * Whether start and end may be the same day. Stays need at least one night, so booking callers pass `false`;
   * a one-day report range keeps the default.
   */
  allowSameDay?: boolean;
  /** Latest selectable start, inclusive; the end may go past it (e.g. how far ahead a stay can be declared). */
  maxStart?: IsoDate;
  closeOnSelect?: boolean;
  selectionLabels?: { start: string; end: string; reset: string };
  onSelectionPendingChange?: (pending: boolean) => void;
  onClear?: () => void;
  /** Opt-in inline calendar with explicit editable endpoints and a announced selection phase. */
  guidedSelection?: { startPrompt: string; endPrompt: string; completePrompt: string; compact?: boolean };
}

export type Focusable = { focus?: (options?: { preventScroll?: boolean }) => void } | null;

export function PickerTrigger({
  appearance = 'field',
  id,
  label,
  text,
  open,
  disabled,
  invalid,
  describedBy,
  triggerRef,
  controlRef,
  onPress,
}: {
  id?: string;
  label: string;
  text: string | null;
  open: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  triggerRef: { current: Focusable };
  controlRef?: Ref<FocusableControl>;
  onPress: () => void;
  appearance?: 'field' | 'toolbar';
}) {
  const geometry = useControlGeometry();
  const height = appearance === 'toolbar' ? geometry.height : geometry.fieldHeight;
  return (
    <Button
      ref={(node: Focusable) => {
        triggerRef.current = node;
        setControlRef(controlRef, node);
      }}
      id={id}
      intent={appearance === 'toolbar' ? 'ghost' : 'outline'}
      height={height ?? '$field'}
      minHeight={height ?? 44}
      borderRadius="$field"
      paddingHorizontal="$md"
      paddingVertical={0}
      justifyContent="flex-start"
      gap="$sm"
      borderColor={
        invalid
          ? '$desktopDestructiveAction'
          : open
            ? '$primary'
            : appearance === 'toolbar'
              ? 'transparent'
              : '$borderColor'
      }
      disabled={disabled}
      aria-label={text ? `${label}: ${text}` : label}
      aria-invalid={invalid || undefined}
      aria-describedby={[describedBy, id && text ? `${id}-value` : undefined].filter(Boolean).join(' ') || undefined}
      aria-expanded={open}
      {...(!isWeb ? { accessibilityState: { expanded: open, disabled } } : {})}
      onPress={onPress}
    >
      <Calendar size={16} color="$muted" />
      <Text
        id={id && text ? `${id}-value` : undefined}
        flex={1}
        numberOfLines={1}
        textAlign="left"
        fontSize={height !== undefined ? 14 : undefined}
        fontWeight={appearance === 'toolbar' ? '600' : undefined}
        color={text ? '$color' : '$muted'}
      >
        {text ?? label}
      </Text>
    </Button>
  );
}

/** Single date field; the value is an ISO civil date (`YYYY-MM-DD`). Presentation only. */
export function DatePicker({
  appearance = 'field',
  id,
  ref,
  value,
  onValueChange,
  label,
  placeholder,
  disabled,
  invalid,
  describedBy,
  weekStartsOn = 1,
  locale,
  formatDate,
  defaultOpen = false,
  previousMonthLabel,
  nextMonthLabel,
  ...constraints
}: DatePickerProps) {
  const format = useCalendarFormat(locale);
  const trigger = useRef<Focusable>(null);
  const [open, setOpen] = useState(defaultOpen);
  const anchor = useCalendarAnchor(value, constraints);
  const calendar = useCalendarStep();
  const show = (next: boolean) => {
    if (next) {
      anchor.reopen(value);
      calendar.reset();
    }
    setOpen(next);
    if (!next) trigger.current?.focus?.({ preventScroll: true });
  };
  return (
    <YStack gap="$sm">
      <PickerTrigger
        appearance={appearance}
        id={id}
        label={placeholder ?? label}
        text={value && isIsoDate(value) ? (formatDate ?? format.short)(value) : null}
        open={open}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        triggerRef={trigger}
        controlRef={ref}
        onPress={() => show(!open)}
      />
      <PickerPopover
        open={open && !disabled}
        anchor={trigger}
        label={label}
        onDismiss={() => setOpen(false)}
        onBack={calendar.back}
      >
        <CalendarGrid
          {...constraints}
          bare
          month={anchor.month}
          onMonthChange={anchor.setMonth}
          focusedDate={anchor.focused}
          onFocusedDateChange={anchor.setFocused}
          dayRole={(date) => (date === value ? 'single' : null)}
          onSelect={(date) => {
            anchor.choose(date);
            onValueChange(date);
            show(false);
          }}
          step={calendar.step}
          onStepChange={calendar.setStep}
          weekStartsOn={weekStartsOn}
          locale={locale}
          focusOnMount={!defaultOpen}
          previousMonthLabel={previousMonthLabel}
          nextMonthLabel={nextMonthLabel}
        />
      </PickerPopover>
    </YStack>
  );
}

/** Start and end on one calendar: the first press picks the start, the second the end. Presentation only. */
export function DateRangePicker({ guidedSelection, ...props }: DateRangePickerProps) {
  return guidedSelection ? (
    <GuidedDateRangePicker {...props} guidedSelection={guidedSelection} />
  ) : (
    <PopoverDateRangePicker {...props} />
  );
}

function PopoverDateRangePicker({
  id,
  ref,
  value,
  onValueChange,
  label,
  placeholder,
  disabled,
  invalid,
  describedBy,
  weekStartsOn = 1,
  locale,
  formatDate,
  defaultOpen = false,
  allowSameDay = true,
  maxStart,
  closeOnSelect = true,
  selectionLabels,
  onSelectionPendingChange,
  onClear,
  previousMonthLabel,
  nextMonthLabel,
  ...constraints
}: Omit<DateRangePickerProps, 'guidedSelection'>) {
  const t = useUiText();
  const format = useCalendarFormat(locale);
  const trigger = useRef<Focusable>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [pending, setPending] = useState<IsoDate | null>(null);
  const range = value && isIsoDate(value.start) && isIsoDate(value.end) ? value : null;
  const anchor = useCalendarAnchor(range?.start, constraints);
  const calendar = useCalendarStep();
  const show = (next: boolean, refocus = true) => {
    if (next) {
      anchor.reopen(range?.start);
      calendar.reset();
    }
    setPending(null);
    onSelectionPendingChange?.(false);
    setOpen(next);
    if (!next && refocus) trigger.current?.focus?.({ preventScroll: true });
  };
  const dayRole = (date: IsoDate): CalendarDayRole | null => {
    if (pending) return date === pending ? 'single' : null;
    return range ? spanDayRole(date, range) : null;
  };
  const text = (formatDate ?? format.short) as (date: IsoDate) => string;
  return (
    <YStack gap="$sm">
      <PickerTrigger
        id={id}
        label={placeholder ?? label}
        text={range ? t('{0} – {1}', text(range.start), text(range.end)) : null}
        open={open}
        disabled={disabled}
        invalid={invalid}
        describedBy={describedBy}
        triggerRef={trigger}
        controlRef={ref}
        onPress={() => show(!open)}
      />
      <PickerPopover
        open={open && !disabled}
        anchor={trigger}
        label={label}
        onDismiss={() => show(false, false)}
        onBack={calendar.back}
      >
        <YStack gap="$sm">
          {selectionLabels && (
            <>
              <XStack gap="$sm" role="status">
                {[
                  { label: selectionLabels.start, date: pending ?? range?.start, active: !pending && !range },
                  { label: selectionLabels.end, date: pending ? null : range?.end, active: Boolean(pending) },
                ].map((item) => (
                  <YStack
                    key={item.label}
                    flex={1}
                    padding="$sm"
                    borderWidth={1}
                    borderColor={item.active ? '$primary' : '$borderColor'}
                    borderRadius="$field"
                    backgroundColor={item.active ? '$subtle' : '$background'}
                    gap="$xs"
                  >
                    <Text variant="caption" muted>
                      {item.label}
                    </Text>
                    <Text fontWeight="600">{item.date ? text(item.date) : '—'}</Text>
                  </YStack>
                ))}
              </XStack>
              <Button
                intent="outline"
                disabled={!pending && !range}
                onPress={() => {
                  setPending(null);
                  onSelectionPendingChange?.(false);
                  onClear?.();
                  anchor.moveTo(anchorCalendar(null, constraints).focused);
                }}
              >
                {selectionLabels.reset}
              </Button>
            </>
          )}
          <CalendarGrid
            {...constraints}
            bare
            // The start may not pass maxStart, so until one is pending the calendar ends there; the end runs to max.
            max={pending ? constraints.max : latestStart(constraints.max, maxStart)}
            month={anchor.month}
            onMonthChange={anchor.setMonth}
            focusedDate={anchor.focused}
            onFocusedDateChange={anchor.setFocused}
            dayRole={dayRole}
            // Only once a start is pending: a press then either ends the range or starts it over at the day.
            previewSpan={(date) => {
              if (!pending) return null;
              const next = rangePress(pending, date, allowSameDay);
              return { start: next.start, end: next.end ?? next.start };
            }}
            onSelect={(date) => {
              const next = rangePress(pending, date, allowSameDay);
              if (!pending || next.end === null) {
                setPending(date);
                onSelectionPendingChange?.(true);
                return;
              }
              anchor.choose(pending);
              onValueChange({ start: pending, end: next.end });
              setPending(null);
              onSelectionPendingChange?.(false);
              if (closeOnSelect) show(false);
            }}
            step={calendar.step}
            onStepChange={calendar.setStep}
            weekStartsOn={weekStartsOn}
            locale={locale}
            focusOnMount={!defaultOpen}
            previousMonthLabel={previousMonthLabel}
            nextMonthLabel={nextMonthLabel}
          />
          {/* With selection labels the start and end boxes already show a complete range; only the prompts remain. */}
          {(pending || !range || !selectionLabels) && (
            <XStack paddingHorizontal="$xs">
              <Text variant="caption" muted role="status">
                {pending
                  ? t('Chọn ngày kết thúc')
                  : range
                    ? t('{0} – {1}', text(range.start), text(range.end))
                    : t('Chọn ngày bắt đầu')}
              </Text>
            </XStack>
          )}
        </YStack>
      </PickerPopover>
    </YStack>
  );
}

const RangeEndpoint = styled(TamaguiButton, {
  name: 'UIDateRangeEndpoint',
  unstyled: true,
  flex: 1,
  minWidth: 0,
  minHeight: 64,
  height: 'auto',
  padding: '$sm',
  borderWidth: 1,
  borderRadius: '$field',
  borderColor: '$borderColor',
  backgroundColor: '$background',
  alignItems: 'stretch',
  justifyContent: 'center',
  focusVisibleStyle: insetFocus,
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.8 },
  variants: {
    active: { true: { borderColor: '$primary', backgroundColor: '$subtle' } },
    invalid: { true: { borderColor: '$desktopDestructiveAction' } },
    compact: { true: { minHeight: 48, paddingVertical: '$xs' } },
  } as const,
});

const RangeReset = styled(TamaguiButton, {
  name: 'UIDateRangeReset',
  unstyled: true,
  minHeight: 32,
  height: 32,
  paddingHorizontal: '$sm',
  borderRadius: '$field',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: 'transparent',
  focusVisibleStyle: insetFocus,
  hoverStyle: { backgroundColor: '$subtle' },
  pressStyle: { opacity: 0.8 },
});

function GuidedDateRangePicker({
  id,
  value,
  onValueChange,
  label,
  disabled,
  invalid,
  describedBy,
  weekStartsOn = 1,
  locale,
  formatDate,
  allowSameDay = true,
  maxStart,
  selectionLabels,
  onSelectionPendingChange,
  onClear,
  previousMonthLabel,
  nextMonthLabel,
  guidedSelection,
  min,
  max,
  isDateDisabled,
}: DateRangePickerProps) {
  const t = useUiText();
  const format = useCalendarFormat(locale);
  const constraints = { min, max, isDateDisabled };
  const valid =
    value &&
    isIsoDate(value.start) &&
    isIsoDate(value.end) &&
    (value.end > value.start || (allowSameDay && value.end === value.start))
      ? value
      : null;
  const [phase, setPhase] = useState<'start' | 'end' | 'complete'>(valid ? 'complete' : 'start');
  const [draftStart, setDraftStart] = useState<IsoDate | null>(null);
  const pendingChange = useRef(onSelectionPendingChange);
  useEffect(() => {
    pendingChange.current = onSelectionPendingChange;
  }, [onSelectionPendingChange]);
  // A staged start belongs to this mounted picker; the controlled completed range survives leaving the screen.
  useEffect(() => {
    pendingChange.current?.(false);
    return () => pendingChange.current?.(false);
  }, []);
  const anchor = useCalendarAnchor(valid?.start, constraints);
  const calendar = useCalendarStep();
  const start = draftStart ?? valid?.start;
  const end = valid?.end && start && (valid.end > start || (allowSameDay && valid.end === start)) ? valid.end : null;
  const earliestEnd = start ? clampDate(addDays(start, allowSameDay ? 0 : 1), { min }) : min;
  const text = formatDate ?? format.short;
  const endEndpoint = useRef<Focusable>(null);
  const returnToEndpoint = useRef(false);
  useEffect(() => {
    if (phase === 'complete' && returnToEndpoint.current) {
      returnToEndpoint.current = false;
      endEndpoint.current?.focus?.({ preventScroll: true });
    }
  }, [phase]);
  const chooseEndpoint = (next: 'start' | 'end') => {
    setPhase(next);
    setDraftStart(draftStart ?? valid?.start ?? null);
    onSelectionPendingChange?.(true);
    anchor.moveTo(
      anchorCalendar(next === 'start' ? start : (end ?? start), {
        ...constraints,
        min: next === 'end' ? earliestEnd : min,
      }).focused,
    );
  };
  const compact = guidedSelection?.compact === true;
  const clear = () => {
    onClear?.();
    setDraftStart(null);
    setPhase('start');
    onSelectionPendingChange?.(false);
    anchor.moveTo(anchorCalendar(null, constraints).focused);
  };
  return (
    <YStack
      id={id}
      gap={compact ? '$xs' : '$sm'}
      flex={compact ? 1 : undefined}
      minHeight={compact ? 0 : undefined}
      role="group"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      {...(isWeb
        ? {
            // Escape leaves the year wheel or the month grid for the days; an enclosing dialog stays open meanwhile.
            onKeyDown: (event: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
              if (event.key !== 'Escape' || !calendar.back()) return;
              event.preventDefault();
              event.stopPropagation();
            },
          }
        : {})}
    >
      <XStack gap="$sm" flexShrink={0}>
        {(
          [
            { key: 'start', label: selectionLabels?.start ?? t('Chọn ngày bắt đầu'), date: start },
            { key: 'end', label: selectionLabels?.end ?? t('Chọn ngày kết thúc'), date: end },
          ] as const
        ).map((item) => (
          <RangeEndpoint
            key={item.key}
            ref={
              item.key === 'end'
                ? (node: Focusable) => {
                    endEndpoint.current = node;
                  }
                : undefined
            }
            type="button"
            active={phase === item.key}
            compact={compact}
            invalid={invalid}
            disabled={disabled || (item.key === 'end' && !start)}
            aria-pressed={phase === item.key}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            aria-label={item.date ? `${item.label}: ${text(item.date)}` : item.label}
            onPress={() => chooseEndpoint(item.key)}
          >
            <YStack gap={compact ? 0 : '$xs'} alignItems="flex-start">
              <Text
                variant="caption"
                lineHeight={compact ? 16 : undefined}
                color={phase === item.key ? '$actionTextThemed' : '$muted'}
              >
                {item.label}
              </Text>
              <Text fontWeight="600" lineHeight={compact ? 20 : undefined} textAlign="left">
                {item.date ? text(item.date) : '—'}
              </Text>
            </YStack>
          </RangeEndpoint>
        ))}
      </XStack>
      <XStack alignItems="center" gap="$sm" flexShrink={0}>
        <Text flex={1} variant="caption" muted role="status">
          {phase === 'start'
            ? guidedSelection?.startPrompt
            : phase === 'end'
              ? guidedSelection?.endPrompt
              : guidedSelection?.completePrompt}
        </Text>
        {selectionLabels &&
          onClear &&
          (valid || draftStart) &&
          (compact ? (
            <RangeReset type="button" disabled={disabled} onPress={clear}>
              <Text variant="caption" color="$actionTextThemed">
                {selectionLabels.reset}
              </Text>
            </RangeReset>
          ) : (
            <Button intent="ghost" disabled={disabled} onPress={clear}>
              {selectionLabels.reset}
            </Button>
          ))}
      </XStack>
      <CalendarGrid
        compact={compact}
        min={phase === 'end' ? earliestEnd : min}
        // The start may not pass maxStart, so outside the end phase the calendar ends there; the end runs to max.
        max={phase === 'end' && start ? max : latestStart(max, maxStart)}
        isDateDisabled={(date) =>
          Boolean(disabled || isDateDisabled?.(date)) ||
          Boolean(phase === 'end' && start && (date < start || (!allowSameDay && date === start)))
        }
        month={anchor.month}
        onMonthChange={anchor.setMonth}
        focusedDate={anchor.focused}
        onFocusedDateChange={anchor.setFocused}
        dayRole={(date) => (start ? spanDayRole(date, { start, end: end ?? start }) : null)}
        // Days before the start are disabled while the end is chosen, so a press there never needs previewing.
        previewSpan={(date) => (phase === 'end' && start ? { start, end: date } : null)}
        onSelect={(date) => {
          if (phase !== 'end' || !start) {
            setDraftStart(date);
            setPhase('end');
            anchor.setFocused(clampDate(addDays(date, allowSameDay ? 0 : 1), constraints));
            onSelectionPendingChange?.(true);
            return;
          }
          anchor.choose(start);
          onValueChange({ start, end: date });
          returnToEndpoint.current = true;
          setDraftStart(null);
          setPhase('complete');
          onSelectionPendingChange?.(false);
        }}
        step={calendar.step}
        onStepChange={calendar.setStep}
        weekStartsOn={weekStartsOn}
        locale={locale}
        previousMonthLabel={previousMonthLabel}
        nextMonthLabel={nextMonthLabel}
      />
    </YStack>
  );
}
