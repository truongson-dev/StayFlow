import { useId, useState, type ReactNode } from 'react';
import { isWeb, XStack, YStack } from 'tamagui';
import { CircleAlert, Clock } from '../icons';
import { parseTimeOfDay, timeOfDayDraft, type TimeOfDay } from '../lib/time-of-day';
import { DatePicker, DateRangePicker, type DatePickerProps, type DateRangePickerProps } from './date-picker';
import { useFieldFocusTarget } from './focus-field';
import { useFormFieldError, type FocusableControl } from './form-scope';
import { InputField } from './input-field';
import { Label, Text } from './typography';

/**
 * The one form label: 13/18 at weight 600 above every control (input, select, date, time, stepper), with a red
 * ` *` (hidden from assistive technology, so the accessible name is the label alone) when the value is required.
 * Forms never hand-roll a label from `Text`.
 */
export function FieldLabel({
  children,
  htmlFor,
  id,
  required,
  action,
  'aria-label': accessibilityLabel,
}: {
  children: ReactNode;
  htmlFor?: string;
  id?: string;
  required?: boolean;
  /** Sits at the end of the label's line, e.g. a link that changes how the field is filled. */
  action?: ReactNode;
  /** A compact visible label may retain a more specific accessible name, e.g. a row number. */
  'aria-label'?: string;
}) {
  const label = (
    <Label
      htmlFor={htmlFor}
      id={id}
      aria-label={accessibilityLabel}
      height="auto"
      minHeight={18}
      fontSize={13}
      lineHeight={18}
      fontWeight="600"
      color="$color"
    >
      {children}
      {required && (
        <Text aria-hidden color="$desktopDangerText" fontSize={13} lineHeight={18} fontWeight="600">
          {' *'}
        </Text>
      )}
    </Label>
  );
  if (!action) return label;
  return (
    <XStack alignItems="center" justifyContent="space-between" gap={12} minWidth={0}>
      {label}
      {action}
    </XStack>
  );
}

/** What a `Field` hands its control so the label, hint, required and invalid state reach it. */
export interface FieldControl {
  id: string;
  describedBy?: string;
  invalid: boolean;
  /** Sets `aria-required` on the control; the visible ` *` stays on the label. */
  required: boolean;
  /** Attach to the control so a failed submit can focus it on native (web finds it by `id`). */
  ref: (node: FocusableControl | null) => void;
}

/**
 * The inline problem under an invalid control: a danger alert glyph and the message, linked to the control through
 * `aria-describedby` by its `id`. The only place a validation problem is shown; there is no summary box or toast.
 */
export function FieldErrorText({ id, children }: { id: string; children: ReactNode }) {
  return (
    <XStack id={id} gap={6} alignItems="flex-start" minWidth={0}>
      <XStack paddingTop={1} flexShrink={0}>
        <CircleAlert size={14} color="$desktopDangerText" />
      </XStack>
      <Text flex={1} minWidth={0} fontSize={12} lineHeight={16} color="$desktopDangerText">
        {children}
      </Text>
    </XStack>
  );
}

/**
 * Label, control and hint of one form value. The control receives the label's `id`, the hint and error ids, and
 * the required and invalid state through the render function. The `error` is linked text under the control, read with it through `aria-describedby`;
 * it is not a live region per field. Inside a `Form`/`FormScope` a named field without an `error` prop shows
 * the form's error for its name. `name` registers the control in the surrounding scope, so a failed submit can focus it.
 */
export function Field({
  label,
  labelAction,
  name,
  required,
  hint,
  error: givenError,
  id: givenId,
  children,
}: {
  label: string;
  /** Sits at the end of the label's line. */
  labelAction?: ReactNode;
  name?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  id?: string;
  children: ReactNode | ((control: FieldControl) => ReactNode);
}) {
  const generated = useId();
  const id = givenId ?? generated;
  const target = useFieldFocusTarget({ name, id });
  const { error } = useFormFieldError(name, givenError);
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <YStack ref={target.frame} gap={isWeb ? 8 : 6} minWidth={0} flexShrink={0}>
      <FieldLabel htmlFor={id} required={required} action={labelAction}>
        {label}
      </FieldLabel>
      {typeof children === 'function'
        ? children({
            id,
            describedBy,
            invalid: !!error,
            required: !!required,
            ref: (node) => {
              target.control.current = node;
            },
          })
        : children}
      {error && <FieldErrorText id={`${id}-error`}>{error}</FieldErrorText>}
      {hint && (
        <Text id={`${id}-hint`} fontSize={12} lineHeight={16} color="$muted">
          {hint}
        </Text>
      )}
    </YStack>
  );
}

/**
 * A titled group of fields inside a form or drawer (guest, stay, rooms…). `action` sits at the end of the heading
 * row, e.g. "add room".
 */
export function FormSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <YStack role="group" aria-labelledby={id} gap={16} minWidth={0} flexShrink={0}>
      <XStack alignItems="center" gap={12} minWidth={0}>
        <YStack flex={1} minWidth={0} gap={2}>
          <Text id={id} role="heading" aria-level={3} fontSize={14} lineHeight={20} fontWeight="700">
            {title}
          </Text>
          {description && (
            <Text fontSize={12} lineHeight={16} color="$muted">
              {description}
            </Text>
          )}
        </YStack>
        {action}
      </XStack>
      {children}
    </YStack>
  );
}

type FieldText = Pick<Parameters<typeof Field>[0], 'name' | 'required' | 'hint' | 'error'>;

/** A labelled `DatePicker`: the visible label names the trigger, which shows the reader's `dd/MM/yyyy` date. */
export function DateField({
  label,
  name,
  required,
  hint,
  error,
  ...picker
}: Omit<DatePickerProps, 'id' | 'describedBy'> & FieldText) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <DatePicker id={id} label={label} {...picker} invalid={invalid || picker.invalid} describedBy={describedBy} />
      )}
    </Field>
  );
}

/** A labelled `DateRangePicker`, for a period such as a season or a report range. */
export function DateRangeField({
  label,
  name,
  required,
  hint,
  error,
  ...picker
}: Omit<DateRangePickerProps, 'id' | 'describedBy'> & FieldText) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <DateRangePicker
          id={id}
          label={label}
          {...picker}
          invalid={invalid || picker.invalid}
          describedBy={describedBy}
        />
      )}
    </Field>
  );
}

/**
 * Controlled 24-hour time (`HH:mm`), typed as digits whatever the browser locale: `0815`, `8:15` and `815` all
 * mean 08:15. A complete time is emitted as soon as it is typed; leaving the field with an unfinished or invalid
 * text puts the last valid value back.
 */
export function TimeInput({
  id,
  value,
  onValueChange,
  disabled,
  invalid,
  describedBy,
  accessibilityLabel,
}: {
  id?: string;
  value: string;
  onValueChange: (value: TimeOfDay) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  accessibilityLabel?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <InputField
      appearance="desktop"
      id={id}
      startAdornment={<Clock size={16} color="$muted" />}
      value={draft ?? value}
      placeholder="HH:mm"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      disabled={disabled}
      aria-label={accessibilityLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onFocus={() => setDraft(value)}
      onChangeText={(text) => {
        const next = timeOfDayDraft(text);
        setDraft(next);
        const parsed = next.length === 5 ? parseTimeOfDay(next) : null;
        if (parsed && parsed !== value) onValueChange(parsed);
      }}
      onBlur={() => {
        const parsed = draft === null ? null : parseTimeOfDay(draft);
        if (parsed && parsed !== value) onValueChange(parsed);
        setDraft(null);
      }}
    />
  );
}
