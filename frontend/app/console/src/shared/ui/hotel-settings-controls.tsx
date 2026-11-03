import { useId, useState, type ComponentProps } from 'react';
import { Clock, InputField, groupMoneyDraft, parseTimeOfDay, timeOfDayDraft, type TimeOfDay } from '@di/ui';
import { ControlDensityProvider } from '@di/ui/desktop.web';
import { SelectPopover, type SelectPopoverProps } from '@di/ui/select-popover.web';
import styles from './hotel-settings.module.css';

type SettingsInputProps = Omit<ComponentProps<typeof InputField>, 'appearance' | 'endAdornment'> & { unit?: string };

/** Console Settings control geometry. Shared controls and their validation behavior stay unchanged. */
export function HotelSettingsInput({ unit, containerProps, startAdornment, ...props }: SettingsInputProps) {
  const unitId = useId();
  const describedBy = [props['aria-describedby'], unit ? unitId : undefined].filter(Boolean).join(' ') || undefined;
  return (
    <InputField
      {...props}
      appearance="default"
      fontSize={13}
      fontWeight="400"
      height={34}
      minHeight={34}
      lineHeight={18}
      paddingHorizontal={12}
      paddingVertical={0}
      focusStyle={{ borderWidth: 0, outlineWidth: 0, boxShadow: 'none' }}
      aria-describedby={describedBy}
      startAdornment={startAdornment ? <span className={styles.inputIcon}>{startAdornment}</span> : undefined}
      containerProps={{
        ...containerProps,
        width: '100%',
        height: 36,
        minHeight: 36,
        paddingHorizontal: 0,
        gap: 0,
        borderRadius: 10,
        backgroundColor: '$surfaceWhiteThemed',
        overflow: 'hidden',
      }}
      endAdornment={
        unit ? (
          <span id={unitId} className={styles.inputUnit}>
            {unit}
          </span>
        ) : undefined
      }
    />
  );
}

/** Retains the shared searchable listbox, keyboard navigation, selection and focus handling. */
export function HotelSettingsSelect<Value extends string = string>(props: SelectPopoverProps<Value>) {
  return (
    <ControlDensityProvider density="default">
      <SelectPopover {...props} className={[styles.settingsSelect, props.className].filter(Boolean).join(' ')} />
    </ControlDensityProvider>
  );
}

export function HotelSettingsMoneyInput({
  locale,
  onChangeText,
  ...props
}: Omit<SettingsInputProps, 'onChangeText' | 'inputMode'> & {
  locale: string;
  onChangeText: (text: string) => void;
}) {
  return (
    <HotelSettingsInput
      {...props}
      unit="₫"
      inputMode="numeric"
      onChangeText={(text) => onChangeText(groupMoneyDraft(text, locale))}
    />
  );
}

/** Uses the same public time helpers as TimeInput, with Settings' compact presentation. */
export function HotelSettingsTimeInput({
  value,
  onValueChange,
  disabled,
  invalid,
  describedBy,
  id,
}: {
  id: string;
  value: string;
  onValueChange: (value: TimeOfDay) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <HotelSettingsInput
      id={id}
      startAdornment={<Clock size={16} color="$muted" />}
      value={draft ?? value}
      placeholder="HH:mm"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      disabled={disabled}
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
