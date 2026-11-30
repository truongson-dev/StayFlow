import { Checkbox } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';
import {
  HotelSettingsField,
  HotelSettingsInput,
  HotelSettingsSelect,
  HotelSettingsMoneyInput,
  HotelSettingsTimeInput,
} from '@/shared/ui';
import type { PolicyDraft, PolicyField } from '../lib/policy-form';

export function PolicyFields({
  sectionKey,
  fields,
  draft,
  disabled,
  onEdit,
}: {
  sectionKey: string;
  fields: readonly PolicyField[];
  draft: PolicyDraft;
  disabled: boolean;
  onEdit: (name: string, next: string | boolean) => void;
}) {
  const { t, intl } = useConsoleText();
  return fields.map((field) => (
    <HotelSettingsField
      key={`${sectionKey}-${field.name}`}
      name={field.name}
      label={t(field.label)}
      hint={field.kind === 'time' ? t('Định dạng 24 giờ, ví dụ 14:00.') : undefined}
    >
      {({ id, describedBy, invalid }) =>
        field.kind === 'boolean' ? (
          <Checkbox
            id={id}
            aria-label={t(field.label)}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            checked={draft[field.name] === true}
            disabled={disabled}
            onCheckedChange={(next) => onEdit(field.name, next === true)}
          />
        ) : field.kind === 'choice' ? (
          <HotelSettingsSelect
            id={id}
            appearance="desktop"
            accessibilityLabel={t(field.label)}
            describedBy={describedBy}
            invalid={invalid}
            disabled={disabled}
            value={String(draft[field.name] ?? '')}
            onValueChange={(next) => onEdit(field.name, next)}
            options={field.options.map((option) => ({ value: option.value, label: t(option.label) }))}
          />
        ) : field.kind === 'time' ? (
          <HotelSettingsTimeInput
            id={id}
            describedBy={describedBy}
            invalid={invalid}
            disabled={disabled}
            value={String(draft[field.name] ?? '')}
            onValueChange={(next) => onEdit(field.name, next)}
          />
        ) : field.kind === 'money' ? (
          <HotelSettingsMoneyInput
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            locale={intl}
            textAlign="left"
            disabled={disabled}
            value={String(draft[field.name] ?? '')}
            onChangeText={(next) => onEdit(field.name, next)}
          />
        ) : (
          <HotelSettingsInput
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            inputMode={field.kind === 'number' ? 'numeric' : undefined}
            textAlign={field.kind === 'number' ? 'center' : 'left'}
            unit={field.kind === 'number' ? t(field.unit) : undefined}
            disabled={disabled}
            value={String(draft[field.name] ?? '')}
            onChangeText={(next) => onEdit(field.name, next)}
          />
        )
      }
    </HotelSettingsField>
  ));
}
