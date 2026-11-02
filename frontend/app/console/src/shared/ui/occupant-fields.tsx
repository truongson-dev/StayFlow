import type { ReactNode } from 'react';
import { DateField, Field, FormGrid, FormSection, Input } from '@di/ui';
import { ChoiceField } from '@di/ui/desktop.web';
import { countryOptions } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

type Control<Value extends string = string> = { name: string; value: Value; onChange: (value: Value) => void };
type Choice<Value extends string> = Control<Value> & { options: readonly { value: Value; label: string }[] };

/** Console composition only: field values, bounds, choices and transitions belong to the supplied headless model. */
export function OccupantFields<Gender extends string, Document extends string, Purpose extends string>({
  title,
  description,
  action,
  fields,
  disabled,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  disabled: boolean;
  fields: {
    fullName: Control;
    dateOfBirth: Control & { min: string; max: string };
    gender: Choice<Gender>;
    nationality: Control;
    documentType: Choice<Document>;
    documentNumber: Control & { required: boolean };
    address: Control;
    phone: Control;
    stayPurpose: Choice<Purpose>;
    stayPurposeDetail: Control | null;
  };
}) {
  const { t, intl } = useConsoleText();
  const text = (control: Control, label: string, maxLength: number, required = false) => (
    <Field label={t(label)} name={control.name} required={required}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={control.value}
          maxLength={maxLength}
          disabled={disabled}
          onChangeText={control.onChange}
        />
      )}
    </Field>
  );
  const choice = <Value extends string>(control: Choice<Value>, label: string, required = false) => (
    <ChoiceField
      label={t(label)}
      name={control.name}
      required={required}
      value={control.value}
      disabled={disabled}
      options={control.options.map((option) => ({ ...option, label: t(option.label) }))}
      onValueChange={control.onChange}
    />
  );
  return (
    <FormSection title={title} description={description} action={action}>
      {text(fields.fullName, 'Họ và tên', 120, true)}
      <FormGrid columns={2} gap={16}>
        <DateField
          label={t('Ngày sinh')}
          name={fields.dateOfBirth.name}
          min={fields.dateOfBirth.min}
          max={fields.dateOfBirth.max}
          required
          value={fields.dateOfBirth.value || null}
          disabled={disabled}
          onValueChange={fields.dateOfBirth.onChange}
        />
        {choice(fields.gender, 'Giới tính', true)}
      </FormGrid>
      <ChoiceField
        label={t('Quốc tịch')}
        name={fields.nationality.name}
        required
        value={fields.nationality.value}
        disabled={disabled}
        options={countryOptions(intl, fields.nationality.value)}
        onValueChange={fields.nationality.onChange}
      />
      <FormGrid columns={2} gap={16}>
        {choice(fields.documentType, 'Loại giấy tờ')}
        {text(fields.documentNumber, 'Số giấy tờ', 32, fields.documentNumber.required)}
      </FormGrid>
      {text(fields.address, 'Địa chỉ', 300, true)}
      {text(fields.phone, 'Số điện thoại', 20)}
      {choice(fields.stayPurpose, 'Lý do lưu trú', true)}
      {fields.stayPurposeDetail && text(fields.stayPurposeDetail, 'Lý do lưu trú chi tiết', 500, true)}
    </FormSection>
  );
}
