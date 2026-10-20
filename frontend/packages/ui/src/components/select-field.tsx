import { FilterControlLabel } from './filter-controls';
import styles from './select-field.module.css';
import { getConfig, getVariableValue, useTheme } from 'tamagui';
import { applicationColorCss } from '../application-colors';
import type { SelectFieldProps } from './select-field.types';
import { useControlGeometry } from './control-density';
import { setControlRef } from './form-scope';

type Options<Value extends string> = SelectFieldProps<Value>['options'];

/** Adjacent options sharing a `group` form one run; an option without a group stands alone. */
function optionRuns<Value extends string>(options: Options<Value>) {
  const runs: { group?: string; options: Options<Value>[number][] }[] = [];
  for (const option of options) {
    const last = runs.at(-1);
    if (option.group !== undefined && last?.group === option.group) last.options.push(option);
    else runs.push({ group: option.group, options: [option] });
  }
  return runs;
}

/** Browser-native choice control with shared UI styling. */
export function SelectField<Value extends string>({
  id,
  value,
  options,
  onValueChange,
  disabled,
  invalid,
  describedBy,
  accessibilityLabel,
  appearance,
  className,
  ref,
}: SelectFieldProps<Value>) {
  const theme = useTheme();
  const { height } = useControlGeometry();
  const desktop = appearance === 'desktop';
  const rounded = appearance === 'rounded';
  // The default select reads like the text inputs beside it: same `$body` size and body font family.
  const body = getConfig().fonts.body;
  return (
    <FilterControlLabel label={accessibilityLabel}>
      <select
        ref={(node) => setControlRef(ref, node)}
        className={[desktop ? styles.desktop : undefined, className].filter(Boolean).join(' ')}
        id={id}
        value={value}
        disabled={disabled}
        aria-label={accessibilityLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          const target = event.currentTarget;
          if (!('value' in target) || typeof target.value !== 'string') return;
          const option = options.find((item) => item.value === target.value);
          if (option) onValueChange(option.value);
        }}
        style={{
          height: height ?? (desktop || rounded ? 40 : 34),
          width: '100%',
          minWidth: 0,
          border: rounded
            ? `1px solid ${theme.borderColor.val}`
            : desktop
              ? undefined
              : `1px solid ${applicationColorCss('operationsBorderThemed')}`,
          borderRadius: rounded ? 999 : desktop ? 10 : 8,
          backgroundColor: rounded ? theme.background.val : applicationColorCss('surfaceWhiteThemed'),
          color: rounded ? theme.muted.val : desktop ? theme.color.val : applicationColorCss('operationsTextThemed'),
          padding: desktop ? '0 32px 0 12px' : '0 10px',
          fontFamily: desktop || rounded ? 'inherit' : (getVariableValue(body?.family) as string | undefined),
          fontSize:
            height !== undefined
              ? 14
              : desktop
                ? 13
                : rounded
                  ? 14
                  : (getVariableValue(body?.size.body) as number | undefined),
        }}
      >
        {optionRuns(options).map((run) => {
          const items = run.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ));
          return run.group === undefined ? (
            items
          ) : (
            <optgroup key={`group-${run.options[0]!.value}`} label={run.group}>
              {items}
            </optgroup>
          );
        })}
      </select>
    </FilterControlLabel>
  );
}
