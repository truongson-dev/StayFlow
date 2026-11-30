import { useRef, useState } from 'react';
import { XStack, YStack } from 'tamagui';
import { useUiText } from '../i18n';
import { rangePress, spanDayRole, type DateConstraints, type IsoDate, type Weekday } from '../lib/calendar';
import { Button } from './button';
import { PickerTrigger, type Focusable } from './date-picker';
import { CalendarGrid, type CalendarLabels } from './calendar-grid';
import { PickerPopover } from './picker-popover';
import { TimeInput } from './form-controls';
import { Text } from './typography';
import { useCalendarAnchor } from './use-calendar-anchor';
import { useCalendarStep } from './use-calendar-step';

/** A span with a time at each end: `YYYY-MM-DD` dates and `HH:mm` times, as the fields show and emit them. */
export interface DateTimeRange {
  start: IsoDate;
  startTime: string;
  end: IsoDate;
  endTime: string;
}

/** A quick choice: pressing it fills the range being edited, which still has to be applied. */
export interface DateTimeRangePreset {
  key: string;
  label: string;
  value: DateTimeRange;
}

export interface DateTimeRangePickerProps extends DateConstraints, CalendarLabels {
  /** Accessible name of the trigger and of the popover. */
  label: string;
  value: DateTimeRange;
  /** Called with the range being edited when Apply is pressed; Cancel or a press outside drops the edit. */
  onApply: (value: DateTimeRange) => void;
  /** The trigger's text: the caller words the range, since it knows what the times mean. */
  text: string;
  presets?: readonly DateTimeRangePreset[];
  /** Shows the times but lets nobody edit them, e.g. for figures that are counted per date. */
  timesDisabled?: boolean;
  /** One line under the times, e.g. why they are disabled. */
  timeNote?: string;
  /** Marks the trigger with the error border, e.g. when the range in force was refused; Apply stays available. */
  invalid?: boolean;
  /** Defaults to Monday, the Vietnamese convention. */
  weekStartsOn?: Weekday;
  locale?: string;
}

const sameRange = (a: DateTimeRange, b: DateTimeRange) =>
  a.start === b.start && a.startTime === b.startTime && a.end === b.end && a.endTime === b.endTime;

/**
 * One trigger showing a range of dates and times, and one popover under it: quick choices, a calendar where the first
 * press picks the start and the second the end, a time for each end, and Cancel / Apply. Nothing is checked here: what
 * the range may be is the caller's (or the server's) rule, so Apply is never disabled for validity. Presentation only.
 */
export function DateTimeRangePicker({
  label,
  value,
  onApply,
  text,
  presets = [],
  timesDisabled = false,
  timeNote,
  invalid,
  weekStartsOn = 1,
  locale,
  previousMonthLabel,
  nextMonthLabel,
  ...constraints
}: DateTimeRangePickerProps) {
  const t = useUiText();
  const trigger = useRef<Focusable>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [pending, setPending] = useState<IsoDate | null>(null);
  const anchor = useCalendarAnchor(draft.start, constraints);
  const calendar = useCalendarStep();
  const show = (next: boolean, refocus = true) => {
    if (next) {
      setDraft(value);
      anchor.reopen(value.start);
      calendar.reset();
    }
    setPending(null);
    setOpen(next);
    if (!next && refocus) trigger.current?.focus?.({ preventScroll: true });
  };
  return (
    <YStack>
      <PickerTrigger
        label={label}
        text={text}
        open={open}
        invalid={invalid}
        triggerRef={trigger}
        onPress={() => show(!open)}
      />
      <PickerPopover
        open={open}
        anchor={trigger}
        label={label}
        onDismiss={() => show(false, false)}
        onBack={calendar.back}
      >
        <YStack gap="$sm">
          {presets.length > 0 && (
            <XStack gap="$xs" flexWrap="wrap">
              {presets.map((preset) => {
                const chosen = sameRange(draft, preset.value);
                return (
                  <Button
                    key={preset.key}
                    intent={chosen ? 'secondary' : 'outline'}
                    compactAction
                    aria-pressed={chosen}
                    onPress={() => {
                      setDraft(preset.value);
                      setPending(null);
                      anchor.moveTo(preset.value.start);
                    }}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </XStack>
          )}
          <CalendarGrid
            {...constraints}
            bare
            month={anchor.month}
            onMonthChange={anchor.setMonth}
            focusedDate={anchor.focused}
            onFocusedDateChange={anchor.setFocused}
            dayRole={(date) => spanDayRole(date, { start: draft.start, end: draft.end })}
            previewSpan={(date) => {
              if (!pending) return null;
              const next = rangePress(pending, date, true);
              return { start: next.start, end: next.end ?? next.start };
            }}
            onSelect={(date) => {
              const next = rangePress(pending, date, true);
              if (!pending || next.end === null) {
                // A lone press is a one-day range until the end is pressed, so Apply always has a whole range.
                setPending(date);
                setDraft((previous) => ({ ...previous, start: date, end: date }));
                return;
              }
              setDraft((previous) => ({ ...previous, start: pending, end: next.end ?? pending }));
              setPending(null);
            }}
            step={calendar.step}
            onStepChange={calendar.setStep}
            weekStartsOn={weekStartsOn}
            locale={locale}
            focusOnMount
            previousMonthLabel={previousMonthLabel}
            nextMonthLabel={nextMonthLabel}
          />
          <XStack gap="$sm">
            {(
              [
                { key: 'startTime', name: t('Từ giờ'), time: draft.startTime },
                { key: 'endTime', name: t('Đến giờ'), time: draft.endTime },
              ] as const
            ).map((field) => (
              <YStack key={field.key} flex={1} minWidth={0} gap="$xs">
                <Text variant="caption" muted>
                  {field.name}
                </Text>
                <TimeInput
                  value={field.time}
                  accessibilityLabel={field.name}
                  disabled={timesDisabled}
                  onValueChange={(time) => setDraft((previous) => ({ ...previous, [field.key]: time }))}
                />
              </YStack>
            ))}
          </XStack>
          {timeNote && (
            <Text variant="caption" muted role="note">
              {timeNote}
            </Text>
          )}
          <XStack gap="$sm">
            <Button intent="outline" flex={1} onPress={() => show(false)}>
              {t('Hủy')}
            </Button>
            <Button
              flex={1}
              onPress={() => {
                onApply(draft);
                show(false);
              }}
            >
              {t('Áp dụng')}
            </Button>
          </XStack>
        </YStack>
      </PickerPopover>
    </YStack>
  );
}
