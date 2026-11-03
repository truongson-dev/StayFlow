import type { ReactNode } from 'react';
import { DatePicker, Input, YStack } from '@di/ui';
import { SelectPopover } from '@di/ui/select-popover.web';
import {
  genderSchema,
  type Gender,
  documentTypeOf,
  ageOn,
  DOCUMENT_REQUIRED_AGE,
  documentTypesFor,
  type DocumentType,
  type PersonDraft,
  type PersonDraftField,
  type PersonRole,
} from '@repo/entities/checkin-group';
import { intlLocale } from '@repo/shared/i18n';
import { countryOptions } from '@repo/shared/lib';
import { useGuestText } from '@/shared/lib';
import { DeclarationField } from './declaration-field';
import { questionFields, type PersonQuestion, type OptionalPersonField } from './person-questions';
import { documentTypeLabels, genderLabels } from './labels';

/** Fields of one declared person; the draft lives in the caller's memory only. */
export function PersonForm({
  idPrefix,
  role,
  value,
  onChange,
  error: fieldError,
  name,
  today,
  disabled,
  section,
  question,
  optionalField,
  documentAction,
}: {
  idPrefix: string;
  role: PersonRole;
  value: PersonDraft;
  onChange: (value: PersonDraft) => void;
  /** The form's translated problem of a field: shown only once the guest tried to continue. */
  error: (field: PersonDraftField) => string | undefined;
  /** The form field name of a person field, so a refused step focuses it. */
  name: (field: PersonDraftField) => string;
  today: string;
  disabled?: boolean;
  section?: 'identity' | 'contact';
  question?: PersonQuestion;
  optionalField?: OptionalPersonField;
  documentAction?: ReactNode;
}) {
  const { t, locale } = useGuestText();
  const set = <K extends keyof PersonDraft>(field: K, next: PersonDraft[K]) => onChange({ ...value, [field]: next });
  const error = (field: PersonDraftField) => fieldError(field) ?? null;
  const description = (field: keyof PersonDraft) =>
    [
      field === 'documentNumber' ? `${idPrefix}-${field}-hint` : null,
      error(field) ? `${idPrefix}-${field}-error` : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  // Vietnamese declarations support all configured document types; foreign guests use passports.
  const documentTypes = documentTypesFor(value.nationality);
  const visible = (field: keyof PersonDraft) =>
    !question || questionFields(question, optionalField).some((candidate) => candidate === field);
  const age = value.dateOfBirth ? ageOn(value.dateOfBirth, today) : null;
  const requiresDocument = age === null || age >= DOCUMENT_REQUIRED_AGE;
  const numericDocument = ['cccd', 'cmnd', 'personal_identifier_notice'].includes(documentTypeOf(value));
  const text = (field: 'fullName' | 'phone' | 'email' | 'address' | 'relation' | 'documentNumber') => ({
    id: `${idPrefix}-${field}`,
    value: value[field],
    disabled,
    'aria-invalid': Boolean(error(field)),
    'aria-describedby': description(field),
    ...(error(field)
      ? {
          borderColor: '$desktopDestructiveAction' as const,
          focusStyle: { borderColor: '$desktopDestructiveAction' as const },
        }
      : {}),
    onChangeText: (next: string) => set(field, next),
  });

  return (
    <YStack gap="$sm" data-person-question={question}>
      {section !== 'contact' && (
        <>
          {visible('fullName') && (
            <DeclarationField
              required
              id={`${idPrefix}-fullName`}
              name={name('fullName')}
              label={t('Họ và tên')}
              error={error('fullName')}
            >
              <Input
                {...text('fullName')}
                aria-required
                autoComplete={role === 'REPRESENTATIVE' ? 'name' : 'off'}
                maxLength={120}
              />
            </DeclarationField>
          )}
          {visible('dateOfBirth') && (
            <DeclarationField
              required
              id={`${idPrefix}-dateOfBirth`}
              name={name('dateOfBirth')}
              label={t('Ngày sinh')}
              error={error('dateOfBirth')}
            >
              <DatePicker
                id={`${idPrefix}-dateOfBirth`}
                invalid={Boolean(error('dateOfBirth'))}
                describedBy={description('dateOfBirth')}
                label={t('Ngày sinh')}
                placeholder={t('Chọn ngày sinh')}
                value={value.dateOfBirth}
                onValueChange={(date) => set('dateOfBirth', date)}
                min="1900-01-01"
                max={today}
                disabled={disabled}
              />
            </DeclarationField>
          )}
          {visible('gender') && (
            <DeclarationField id={`${idPrefix}-gender`} name={name('gender')} label={t('Giới tính')}>
              <SelectPopover
                id={`${idPrefix}-gender`}
                value={value.gender ?? ''}
                accessibilityLabel={t('Giới tính')}
                disabled={disabled}
                options={[
                  { value: '', label: t('Không chọn') },
                  ...genderSchema.options.map((gender) => ({ value: gender, label: t(genderLabels[gender]) })),
                ]}
                onValueChange={(next) => set('gender', next === '' ? null : (next as Gender))}
              />
            </DeclarationField>
          )}
          {/* R6-web-20: the ISO code is stored; the guest picks a country named in their own language. */}
          {visible('nationality') && (
            <DeclarationField
              required={requiresDocument || Boolean(value.documentNumber)}
              id={`${idPrefix}-nationality`}
              name={name('nationality')}
              label={t('Quốc tịch')}
              error={error('nationality')}
            >
              <SelectPopover
                id={`${idPrefix}-nationality`}
                required={requiresDocument || Boolean(value.documentNumber)}
                invalid={Boolean(error('nationality'))}
                describedBy={description('nationality')}
                value={value.nationality}
                accessibilityLabel={t('Quốc tịch')}
                disabled={disabled}
                placeholder={t('Chọn quốc tịch')}
                options={countryOptions(intlLocale(locale), value.nationality)}
                onValueChange={(next) => set('nationality', next)}
              />
            </DeclarationField>
          )}
          {(!question || question === 'document') && documentTypes.length > 1 && (
            <DeclarationField id={`${idPrefix}-documentType`} name={name('documentType')} label={t('Loại giấy tờ')}>
              <SelectPopover
                id={`${idPrefix}-documentType`}
                value={documentTypeOf(value)}
                accessibilityLabel={t('Loại giấy tờ')}
                disabled={disabled}
                options={documentTypes.map((type) => ({ value: type, label: t(documentTypeLabels[type]) }))}
                onValueChange={(next) => set('documentType', next as DocumentType)}
              />
            </DeclarationField>
          )}
          {visible('documentNumber') && (
            <DeclarationField
              required={requiresDocument}
              id={`${idPrefix}-documentNumber`}
              name={name('documentNumber')}
              label={t('Số giấy tờ')}
              error={error('documentNumber')}
              hint={t('Trẻ dưới 14 tuổi có thể bỏ trống.')}
            >
              <Input
                {...text('documentNumber')}
                aria-required={requiresDocument}
                maxLength={40}
                inputMode={numericDocument ? 'numeric' : 'text'}
              />
            </DeclarationField>
          )}
          {(!question || question === 'document') && documentAction}
        </>
      )}
      {section !== 'identity' && (
        <>
          {visible('stayPurposeDetail') && value.stayPurpose === 'other' && (
            <DeclarationField
              required
              id={`${idPrefix}-stayPurposeDetail`}
              name={name('stayPurposeDetail')}
              label={t('Lý do lưu trú chi tiết')}
              error={error('stayPurposeDetail')}
            >
              <Input
                id={`${idPrefix}-stayPurposeDetail`}
                aria-required
                value={value.stayPurposeDetail ?? ''}
                disabled={disabled}
                aria-invalid={Boolean(error('stayPurposeDetail'))}
                aria-describedby={description('stayPurposeDetail')}
                {...(error('stayPurposeDetail')
                  ? {
                      borderColor: '$desktopDestructiveAction' as const,
                      focusStyle: { borderColor: '$desktopDestructiveAction' as const },
                    }
                  : {})}
                onChangeText={(next) => set('stayPurposeDetail', next)}
                maxLength={500}
              />
            </DeclarationField>
          )}
          {visible('address') && (
            <DeclarationField
              required
              id={`${idPrefix}-address`}
              name={name('address')}
              label={t('Địa chỉ')}
              error={error('address')}
            >
              <Input {...text('address')} aria-required autoComplete="street-address" maxLength={300} />
            </DeclarationField>
          )}
          {visible('phone') && (
            <DeclarationField
              id={`${idPrefix}-phone`}
              name={name('phone')}
              label={t('Số điện thoại (không bắt buộc)')}
              error={error('phone')}
            >
              <Input {...text('phone')} autoComplete="tel" inputMode="tel" maxLength={24} />
            </DeclarationField>
          )}
          {visible('email') && (
            <DeclarationField
              id={`${idPrefix}-email`}
              name={name('email')}
              label={t('Email (không bắt buộc)')}
              error={error('email')}
            >
              <Input {...text('email')} autoComplete="email" inputMode="email" maxLength={254} />
            </DeclarationField>
          )}
          {visible('relation') && role === 'MEMBER' && (
            <DeclarationField
              id={`${idPrefix}-relation`}
              name={name('relation')}
              label={t('Quan hệ với người đại diện (không bắt buộc)')}
              error={error('relation')}
            >
              <Input {...text('relation')} maxLength={60} />
            </DeclarationField>
          )}
        </>
      )}
    </YStack>
  );
}
