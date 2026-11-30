import { Button, DateField, Field, Input, Plus, SelectField, Text, Trash2, XStack, YStack } from '@di/ui';
import {
  currentStayPurposes,
  documentTypeLabels,
  documentTypesFor,
  stayPurposeLabels,
} from '@repo/entities/checkin-group';
import {
  ageOn,
  birthDateBounds,
  documentRequiredAt,
  manualEntryField,
  withNationality,
  type ManualEntry,
  type ManualPerson,
  type PersonField,
} from '@repo/features/check-in-stay';
import { countryOptions } from '@repo/shared/lib';
import { getUiDateLocale, translateUi, useUiLanguage } from '@/shared/lib';

interface Props {
  entries: readonly ManualEntry[];
  today: string;
  disabled: boolean;
  canAdd: boolean;
  /** More than one guest is typed: any of them may be removed, the representative included. */
  canRemove: boolean;
  onChange: (key: string, person: ManualPerson) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
}

/**
 * The guests the desk types from their documents, one card each, the first being the representative. The cards
 * are the guests of the request (`useManualEntries`): there is no separate step to add a typed one. The fields,
 * their order and rules are the Console's manual check-in (`personFieldErrors`); this must sit in a `Form` whose
 * errors are keyed `<guest key>.<field>`.
 */
export function ManualPeopleForm({ entries, today, disabled, canAdd, canRemove, onChange, onAdd, onRemove }: Props) {
  useUiLanguage();
  return (
    <YStack gap={12} minWidth={0}>
      {entries.map((entry, index) => (
        <PersonCard
          key={entry.key}
          entry={entry}
          number={index + 1}
          today={today}
          disabled={disabled}
          onChange={(person) => onChange(entry.key, person)}
          onRemove={canRemove ? () => onRemove(entry.key) : undefined}
        />
      ))}
      {canAdd && (
        <Button intent="ghost" icon={Plus} alignSelf="flex-start" disabled={disabled} onPress={onAdd}>
          {translateUi('Thêm người ở khác')}
        </Button>
      )}
    </YStack>
  );
}

function PersonCard({
  entry: { key, person },
  number,
  today,
  disabled,
  onChange,
  onRemove,
}: {
  entry: ManualEntry;
  number: number;
  today: string;
  disabled: boolean;
  onChange: (person: ManualPerson) => void;
  onRemove?: () => void;
}) {
  const age = ageOn(person.dateOfBirth, today);
  const name = (field: PersonField) => manualEntryField(key, field);
  const heading = translateUi(number === 1 ? 'Khách {0} · Người đại diện' : 'Khách {0}', number);
  const text = (
    field: 'fullName' | 'documentNumber' | 'phone' | 'address' | 'stayPurposeDetail',
    label: string,
    maxLength: number,
    required = false,
  ) => (
    <Field label={translateUi(label)} name={manualEntryField(key, field)} required={required}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={person[field]}
          maxLength={maxLength}
          disabled={disabled}
          autoComplete="off"
          onChangeText={(value) => onChange({ ...person, [field]: value })}
        />
      )}
    </Field>
  );
  return (
    <YStack
      role="group"
      aria-label={heading}
      gap={12}
      padding={12}
      minWidth={0}
      borderWidth={1}
      borderColor="$borderColor"
      borderRadius="$lg"
    >
      <XStack alignItems="center" gap={8} minWidth={0}>
        <Text flex={1} minWidth={0} fontWeight="700">
          {heading}
        </Text>
        {onRemove && (
          <Button
            intent="ghost"
            iconOnly
            aria-label={translateUi('Xóa khách {0}', number)}
            disabled={disabled}
            onPress={onRemove}
          >
            <Trash2 size={18} />
          </Button>
        )}
      </XStack>
      {text('fullName', 'Họ và tên', 120, true)}
      <XStack gap={12} flexWrap="wrap" alignItems="flex-start">
        <YStack flex={1} minWidth={120}>
          <DateField
            label={translateUi('Ngày sinh')}
            name={name('dateOfBirth')}
            required
            {...birthDateBounds(today)}
            value={person.dateOfBirth || null}
            disabled={disabled}
            onValueChange={(dateOfBirth) => onChange({ ...person, dateOfBirth })}
          />
        </YStack>
        <YStack flex={1} minWidth={120}>
          <Field label={translateUi('Giới tính')} name={name('gender')} required>
            {({ id, describedBy, invalid }) => (
              <SelectField
                id={id}
                accessibilityLabel={translateUi('Giới tính')}
                describedBy={describedBy}
                invalid={invalid}
                value={person.gender}
                disabled={disabled}
                options={[
                  { value: '', label: translateUi('Chọn giới tính') },
                  { value: 'male', label: translateUi('Nam') },
                  { value: 'female', label: translateUi('Nữ') },
                  { value: 'other', label: translateUi('Khác') },
                ]}
                onValueChange={(gender) => onChange({ ...person, gender })}
              />
            )}
          </Field>
        </YStack>
      </XStack>
      <XStack gap={12} flexWrap="wrap" alignItems="flex-start">
        <YStack flex={1} minWidth={120}>
          <Field label={translateUi('Quốc tịch')} name={name('nationality')} required>
            {({ id, describedBy, invalid }) => (
              <SelectField
                id={id}
                accessibilityLabel={translateUi('Quốc tịch')}
                describedBy={describedBy}
                invalid={invalid}
                value={person.nationality}
                disabled={disabled}
                options={countryOptions(getUiDateLocale(), person.nationality)}
                onValueChange={(nationality) => onChange(withNationality(person, nationality))}
              />
            )}
          </Field>
        </YStack>
        <YStack flex={1} minWidth={120}>
          <Field label={translateUi('Loại giấy tờ')} name={name('documentType')}>
            {({ id }) => (
              <SelectField
                id={id}
                accessibilityLabel={translateUi('Loại giấy tờ')}
                value={person.documentType}
                disabled={disabled || documentTypesFor(person.nationality).length < 2}
                options={documentTypesFor(person.nationality).map((value) => ({
                  value,
                  label: translateUi(documentTypeLabels[value]),
                }))}
                onValueChange={(documentType) => onChange({ ...person, documentType })}
              />
            )}
          </Field>
        </YStack>
      </XStack>
      {text('documentNumber', 'Số giấy tờ', 32, documentRequiredAt(age))}
      {text('address', 'Địa chỉ', 300, true)}
      {text('phone', 'Số điện thoại', 20)}
      <Field label={translateUi('Lý do lưu trú')} name={name('stayPurpose')} required>
        {({ id, describedBy, invalid }) => (
          <SelectField
            id={id}
            accessibilityLabel={translateUi('Lý do lưu trú')}
            describedBy={describedBy}
            invalid={invalid}
            value={person.stayPurpose}
            disabled={disabled}
            options={[
              { value: '', label: translateUi('Chọn lý do lưu trú') },
              ...currentStayPurposes.map((value) => ({ value, label: translateUi(stayPurposeLabels[value]) })),
            ]}
            onValueChange={(stayPurpose) => onChange({ ...person, stayPurpose })}
          />
        )}
      </Field>
      {person.stayPurpose === 'other' && text('stayPurposeDetail', 'Lý do lưu trú chi tiết', 500, true)}
    </YStack>
  );
}
