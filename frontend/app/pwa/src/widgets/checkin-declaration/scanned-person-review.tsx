import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, DatePicker, Input, ClipboardPen, Text, XStack, YStack, useFormFieldFocus } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { PagedText } from '@di/ui/paged-text.web';
import { useElementSize, useGuestViewport } from '@/shared/platform';
import { SelectPopover } from '@di/ui/select-popover.web';
import {
  genderSchema,
  type Gender,
  ageOn,
  DOCUMENT_REQUIRED_AGE,
  documentTypeOf,
  documentTypesFor,
  type DocumentType,
  type PersonDraft,
  type PersonDraftField,
} from '@repo/entities/checkin-group';
import { intlLocale } from '@repo/shared/i18n';
import { countryOptions, formatBusinessDate } from '@repo/shared/lib';
import { useGuestText } from '@/shared/lib';
import { documentTypeLabels, genderLabels } from './labels';

type ReviewField = Exclude<PersonDraftField, 'stayPurpose'>;
const labels: Record<ReviewField, string> = {
  fullName: 'Họ và tên',
  dateOfBirth: 'Ngày sinh',
  gender: 'Giới tính',
  nationality: 'Quốc tịch',
  documentType: 'Loại giấy tờ',
  documentNumber: 'Số giấy tờ',
  address: 'Địa chỉ',
  phone: 'Số điện thoại (không bắt buộc)',
  email: 'Email (không bắt buộc)',
  relation: 'Quan hệ với người đại diện (không bắt buộc)',
  stayPurposeDetail: 'Lý do lưu trú chi tiết',
};

const reviewFields = Object.keys(labels) as ReviewField[];

/** Registers one review cell with the surrounding form: focusing it opens that cell's editor. */
function ReviewFocus({ name, onFocus }: { name: string; onFocus: () => void }) {
  useFormFieldFocus(name, onFocus);
  return null;
}

/** One view of all scanned answers. Editing a cell never opens another wizard question. */
export function ScannedPersonReview({
  idPrefix,
  value,
  onChange,
  error: fieldError,
  name,
  today,
  documentError,
  onOpenDuplicate,
}: {
  idPrefix: string;
  value: PersonDraft;
  onChange: (next: PersonDraft) => void;
  /** The form's translated problem of a field: shown only once the guest tried to save. */
  error: (field: PersonDraftField) => string | undefined;
  /** The form field name of a person field; a refused save focuses it by opening its editor. */
  name: (field: PersonDraftField) => string;
  today: string;
  /** The party validator's duplicate-document message; it offers the existing person. */
  documentError?: string | null;
  onOpenDuplicate?: () => void;
}) {
  const { t, locale } = useGuestText();
  const [editing, setEditing] = useState<ReviewField | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const edit = (field: ReviewField) => {
    setDetails(null);
    setEditing(field);
    setEditorOpen(true);
  };
  const countries = countryOptions(intlLocale(locale), value.nationality);
  const age = value.dateOfBirth ? ageOn(value.dateOfBirth, today) : null;
  const needsDocument = age === null || age >= DOCUMENT_REQUIRED_AGE;
  const contactFields: ReviewField[] = ['phone', 'email', 'relation'].filter(
    (field) => Boolean(value[field as ReviewField]) || editing === field,
  ) as ReviewField[];
  const [details, setDetails] = useState<ReviewField | 'contact' | null>(null);
  const viewport = useGuestViewport();
  const error = (field: ReviewField) => fieldError(field) ?? null;
  // While errors are shown, the first one keeps its editor open; fixing it moves on to the next one.
  const failedField = documentError ? 'documentNumber' : reviewFields.find((field) => error(field));
  useEffect(() => {
    if (failedField) {
      setEditing(failedField);
      setDetails(null);
      setEditorOpen(true);
    }
  }, [failedField]);
  const required = (field: ReviewField) =>
    ['fullName', 'dateOfBirth', 'address', 'stayPurposeDetail'].includes(field) ||
    (field === 'documentNumber' && needsDocument) ||
    (field === 'nationality' && (needsDocument || Boolean(value.documentNumber)));
  const set = <K extends ReviewField>(field: K, next: PersonDraft[K]) => onChange({ ...value, [field]: next });
  const display = (field: ReviewField) => {
    if (field === 'gender') return value.gender ? t(genderLabels[value.gender]) : t('Không chọn');
    if (field === 'nationality')
      return countries.find((country) => country.value === value.nationality)?.label ?? value.nationality;
    if (field === 'documentType') return t(documentTypeLabels[documentTypeOf(value)]);
    if (field === 'dateOfBirth')
      return value.dateOfBirth ? formatBusinessDate(value.dateOfBirth, intlLocale(locale)) : t('Chọn ngày sinh');
    return value[field] || '—';
  };
  const control = (field: ReviewField) => {
    const id = `${idPrefix}-${field}`;
    const common = { id, invalid: Boolean(error(field)), describedBy: error(field) ? `${id}-error` : undefined };
    if (field === 'dateOfBirth')
      return (
        <DatePicker
          {...common}
          label={t(labels[field])}
          value={value.dateOfBirth}
          onValueChange={(next) => set(field, next)}
          min="1900-01-01"
          max={today}
        />
      );
    if (field === 'gender')
      return (
        <SelectPopover
          {...common}
          accessibilityLabel={t(labels[field])}
          value={value.gender ?? ''}
          options={[
            { value: '', label: t('Không chọn') },
            ...genderSchema.options.map((gender) => ({ value: gender, label: t(genderLabels[gender]) })),
          ]}
          onValueChange={(next) => set(field, next ? (next as Gender) : null)}
        />
      );
    if (field === 'nationality')
      return (
        <SelectPopover
          {...common}
          required={required(field)}
          accessibilityLabel={t(labels[field])}
          value={value.nationality}
          options={countries}
          searchable
          onValueChange={(next) => set(field, next)}
        />
      );
    if (field === 'documentType')
      return (
        <SelectPopover
          {...common}
          accessibilityLabel={t(labels[field])}
          value={documentTypeOf(value)}
          options={documentTypesFor(value.nationality).map((type) => ({
            value: type,
            label: t(documentTypeLabels[type]),
          }))}
          onValueChange={(next) => set(field, next as DocumentType)}
        />
      );
    const lengths = {
      fullName: 120,
      documentNumber: 40,
      address: 300,
      phone: 24,
      email: 254,
      relation: 60,
      stayPurposeDetail: 500,
    };
    return (
      <Input
        id={id}
        autoFocus
        aria-label={t(labels[field])}
        aria-required={required(field)}
        aria-invalid={Boolean(error(field))}
        aria-describedby={error(field) ? `${id}-error` : undefined}
        value={value[field] ?? ''}
        maxLength={lengths[field]}
        onChangeText={(next) => set(field, next)}
        inputMode={
          field === 'phone'
            ? 'tel'
            : field === 'email'
              ? 'email'
              : field === 'documentNumber' &&
                  ['cccd', 'cmnd', 'personal_identifier_notice'].includes(documentTypeOf(value))
                ? 'numeric'
                : 'text'
        }
        {...(error(field)
          ? {
              borderColor: '$desktopDestructiveAction' as const,
              focusStyle: { borderColor: '$desktopDestructiveAction' as const },
            }
          : {})}
      />
    );
  };
  const rows: ReviewField[][] = [
    ['fullName'],
    ['dateOfBirth', 'gender'],
    ['nationality', 'documentNumber'],
    ['address'],
    ...(value.stayPurpose === 'other' ? [['stayPurposeDetail' as const]] : []),
  ];
  return (
    <YStack data-scanned-review gap="$xs">
      {reviewFields.map((field) => (
        <ReviewFocus key={field} name={name(field)} onFocus={() => edit(field)} />
      ))}
      {rows.map((row, index) => (
        <XStack key={index} gap="$sm" alignItems="flex-start">
          {row.map((field) => (
            <YStack
              key={field}
              flex={1}
              minWidth={0}
              data-review-field={field}
              data-declaration-error={Boolean(error(field)) || undefined}
            >
              <XStack alignItems="center" justifyContent="space-between" gap="$xs">
                <Text variant="caption" lineHeight={16} numberOfLines={1} muted flex={1}>
                  {t(labels[field])}
                  {required(field) && (
                    <Text aria-hidden={true} color="$desktopDestructiveAction">
                      {' '}
                      *
                    </Text>
                  )}
                </Text>
                {['fullName', 'address', 'stayPurposeDetail'].includes(field) && (
                  <Button
                    intent="link"
                    icon={ClipboardPen}
                    height={24}
                    minHeight={24}
                    aria-label={t('Sửa {0}', t(labels[field]))}
                    aria-describedby={`${idPrefix}-${field}-review-value`}
                    onPress={() => edit(field)}
                  >
                    {t('Sửa')}
                  </Button>
                )}
              </XStack>
              {['fullName', 'address', 'stayPurposeDetail'].includes(field) ? (
                <ReviewFullValue
                  id={`${idPrefix}-${field}-review-value`}
                  text={display(field)}
                  onFull={() => setDetails(field)}
                />
              ) : (
                <Button
                  intent="link"
                  height={24}
                  minHeight={24}
                  justifyContent="flex-start"
                  aria-label={t('Sửa {0}', t(labels[field]))}
                  aria-describedby={`${idPrefix}-${field}-review-value`}
                  onPress={() => edit(field)}
                >
                  <Text
                    id={`${idPrefix}-${field}-review-value`}
                    numberOfLines={1}
                    fontSize={16}
                    lineHeight={20}
                    color={error(field) ? '$desktopDestructiveAction' : '$color'}
                  >
                    {display(field)}
                  </Text>
                  <ClipboardPen size={14} color="$actionTextThemed" aria-hidden />
                </Button>
              )}
              {field === 'documentNumber' && (
                <YStack data-review-field="documentType">
                  <Button
                    intent="link"
                    height={24}
                    minHeight={24}
                    justifyContent="flex-start"
                    aria-label={t('Sửa {0}', t(labels.documentType))}
                    aria-describedby={`${idPrefix}-documentType-review-value`}
                    onPress={() => edit('documentType')}
                  >
                    <Text id={`${idPrefix}-documentType-review-value`} variant="caption" color="$color">
                      {display('documentType')}
                    </Text>
                    <ClipboardPen size={14} color="$actionTextThemed" aria-hidden />
                  </Button>
                </YStack>
              )}
            </YStack>
          ))}
        </XStack>
      ))}
      {contactFields.length > 0 && (
        <Button intent="link" height={24} minHeight={24} onPress={() => setDetails('contact')}>
          {t('Thông tin liên hệ')}
        </Button>
      )}
      {details && (
        <ContentDialog
          title={t(details === 'contact' ? 'Thông tin liên hệ' : labels[details])}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setDetails(null)}
        >
          <YStack height={Math.max(96, Math.min(320, (viewport.height || 568) - 160))} minHeight={0}>
            <PagedText
              text={
                details === 'contact'
                  ? contactFields.map((field) => `${t(labels[field])}: ${display(field)}`).join('\n\n')
                  : display(details)
              }
              previousLabel={t('Trang trước')}
              nextLabel={t('Trang tiếp')}
            />
          </YStack>
          {details === 'contact' && (
            <SelectPopover
              accessibilityLabel={t('Thông tin liên hệ')}
              value=""
              placeholder={t('Sửa')}
              options={contactFields.map((field) => ({ value: field, label: t(labels[field]) }))}
              onValueChange={(field) => edit(field as ReviewField)}
            />
          )}
        </ContentDialog>
      )}
      {editorOpen && editing && (
        <ContentDialog
          title={t(labels[editing])}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setEditorOpen(false)}
        >
          <YStack gap="$sm" data-declaration-error={Boolean(error(editing)) || undefined}>
            {control(editing)}
            {error(editing) && (
              <Text
                id={`${idPrefix}-${editing}-error`}
                variant="caption"
                color="$desktopDestructiveAction"
                role="status"
              >
                {error(editing)}
              </Text>
            )}
            {documentError && editing === 'documentNumber' && onOpenDuplicate && (
              <Button
                intent="link"
                height={24}
                minHeight={24}
                onPress={() => {
                  setEditorOpen(false);
                  onOpenDuplicate();
                }}
              >
                {t('Mở người đã có')}
              </Button>
            )}
            <Button onPress={() => setEditorOpen(false)}>{t('Xong')}</Button>
          </YStack>
        </ContentDialog>
      )}
    </YStack>
  );
}

function ReviewFullValue({ id, text, onFull }: { id: string; text: string; onFull: () => void }) {
  const { t } = useGuestText();
  const element = useRef<HTMLElement | null>(null);
  const size = useElementSize();
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const node = element.current;
    setOverflow(Boolean(node && node.scrollHeight > node.clientHeight + 1));
  }, [text, size.width, size.height]);
  return (
    <YStack>
      <Text
        id={id}
        ref={(next) => {
          element.current = next instanceof HTMLElement ? next : null;
          size.ref(next);
        }}
        numberOfLines={2}
        fontSize={16}
        lineHeight={20}
        style={{ display: 'block', overflowWrap: 'anywhere' }}
      >
        {text}
      </Text>
      {overflow && (
        <Button intent="link" height={24} minHeight={24} onPress={onFull}>
          {t('Xem đầy đủ')}
        </Button>
      )}
    </YStack>
  );
}
