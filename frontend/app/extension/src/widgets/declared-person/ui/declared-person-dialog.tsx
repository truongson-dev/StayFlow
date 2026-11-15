import { useState, useRef, type ComponentRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  DatePicker,
  FieldGroup,
  Form,
  Input,
  Label,
  SelectField,
  Text,
  ToastNotice,
  XStack,
  YStack,
  useForm,
  useFieldControls,
  type FocusableControl,
} from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import type { Identity } from '@repo/entities/guest';
import {
  stayPurposeLabels,
  documentTypeOf,
  documentTypesFor,
  personDraftFromIdentity,
  type DocumentType,
  type PersonDraft,
  declaredPersonFieldErrors,
  declaredPersonFieldOrder,
} from '@repo/entities/checkin-group';
import { updateDeclaredPersonMutationOptions } from '@repo/features/update-declared-person';
import { countryName, countryOptions, translateFieldErrors, zonedDate } from '@repo/shared/lib';
import {
  formatBusinessDate,
  getUiDateLocale,
  translateUi,
  useNavigationState,
  useUiLanguage,
  type NavigationReporter,
} from '@/shared/lib';
import { translateMessage, useErrorText } from '@/shared/lib';

type Dependencies = Parameters<typeof updateDeclaredPersonMutationOptions>[0];
const fields = [
  ['fullName', 'Họ và tên'],
  ['nationality', 'Quốc tịch'],
  ['documentType', 'Loại giấy tờ'],
  ['documentNumber', 'Số giấy tờ'],
  ['phone', 'Số điện thoại'],
  ['email', 'Email'],
  ['address', 'Địa chỉ'],
  ['relation', 'Quan hệ với đại diện'],
] as const;

/** View first; edit is explicit. Draft personal data lives only for this dialog's lifetime. */
export function DeclaredPersonDialog({
  identity,
  canEdit,
  dependencies,
  timeZone,
  onClose,
  onEdit,
  onNavigationState,
}: {
  identity: Identity;
  canEdit: boolean;
  dependencies: Dependencies;
  timeZone: string;
  onClose: () => void;
  /** The desk began correcting the person. */
  onEdit?: () => void;
  onNavigationState?: NavigationReporter;
}) {
  useUiLanguage();
  const errorText = useErrorText();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => personDraftFromIdentity(identity));
  const [baseline, setBaseline] = useState(() => personDraftFromIdentity(identity));
  const [leaving, setLeaving] = useState(false);
  const save = useMutation(updateDeclaredPersonMutationOptions(dependencies));
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(baseline);
  useNavigationState(dirty, save.isPending, onNavigationState);
  const stayPurposeInput = useRef<ComponentRef<typeof Input>>(null);
  const birthDatePicker = useRef<FocusableControl>(null);
  const control = useFieldControls<ComponentRef<typeof Input>>();
  const form = useForm({
    errors:
      editing && draft
        ? translateFieldErrors(
            declaredPersonFieldErrors(draft, identity.role, zonedDate(Date.now(), timeZone)),
            translateMessage,
          )
        : {},
    order: declaredPersonFieldOrder,
    busy: save.isPending,
    dirty,
  });
  const submit = () => {
    if (!draft) return;
    save.mutate(
      { identityId: identity.id, draft },
      {
        onSuccess: (updated) => {
          const next = personDraftFromIdentity(updated);
          setDraft(next);
          setBaseline(next);
          setEditing(false);
          form.reset();
        },
      },
    );
  };
  const close = () => {
    if (!save.isPending) {
      if (dirty) setLeaving(true);
      else onClose();
    }
  };
  const change = <K extends keyof PersonDraft>(field: K, value: PersonDraft[K]) => {
    setDraft((previous) => (previous ? { ...previous, [field]: value } : previous));
  };
  const gender = (value: string | null) =>
    translateUi(value === 'male' ? 'Nam' : value === 'female' ? 'Nữ' : value === 'other' ? 'Khác' : 'Chưa cung cấp');
  const display = editing ? draft : personDraftFromIdentity(identity);
  // Preserve the selected declaration document type when editing.
  const documentLabel = (type: DocumentType) =>
    translateUi(
      {
        cccd: 'CCCD',
        cmnd: 'CMND',
        driving_license: 'Giấy phép lái xe',
        passport: 'Hộ chiếu',
        birth_certificate: 'Giấy khai sinh',
        health_insurance: 'Bảo hiểm y tế',
        personal_identifier_notice: 'Thông báo số định danh cá nhân',
      }[type],
    );
  return (
    <ContentDialog
      title={translateUi('Thông tin khách')}
      closeLabel={translateUi('Đóng')}
      closePlacement="header"
      fixedHeader
      onClose={close}
    >
      {save.error && <ToastNotice eventKey={save.error}>{errorText(save.error)}</ToastNotice>}
      {leaving && (
        <YStack gap="$sm">
          <Text>{translateUi('Bỏ thông tin chưa lưu và đóng?')}</Text>
          <ContentDialogActions>
            <Button intent="outline" onPress={() => setLeaving(false)}>
              {translateUi('Tiếp tục chỉnh sửa')}
            </Button>
          </ContentDialogActions>
          <ContentDialogActions>
            <Button onPress={onClose}>{translateUi('Bỏ bản nháp')}</Button>
          </ContentDialogActions>
        </YStack>
      )}
      {!display ? (
        <Text muted>{translateUi('Thông tin đã được xóa')}</Text>
      ) : (
        <Form form={form} onSubmit={submit}>
          <YStack gap="$md">
            <Text muted>
              {translateUi(identity.role === 'REPRESENTATIVE' ? 'Đại diện nhóm' : 'Người đi cùng')} ·{' '}
              {translateUi(identity.reservationId ? 'Đã nhận phòng' : 'Chưa nhận phòng')}
            </Text>
            {display.stayPurpose && <Text>{translateUi(stayPurposeLabels[display.stayPurpose])}</Text>}
            {display.stayPurpose === 'other' && (
              <FieldGroup
                control={editing ? stayPurposeInput : undefined}
                name="stayPurposeDetail"
                label={translateUi('Lý do lưu trú chi tiết')}
                gap="$xs"
              >
                <YStack gap="$xs">
                  <Label htmlFor="person-stay-purpose-detail">{translateUi('Lý do lưu trú chi tiết')}</Label>
                  {editing ? (
                    <Input
                      ref={stayPurposeInput}
                      id="person-stay-purpose-detail"
                      value={display.stayPurposeDetail ?? ''}
                      maxLength={500}
                      disabled={save.isPending}
                      onChangeText={(value) => change('stayPurposeDetail', value)}
                    />
                  ) : (
                    <Text>{display.stayPurposeDetail || translateUi('Chưa cung cấp')}</Text>
                  )}
                </YStack>
              </FieldGroup>
            )}
            {fields.map(([field, label]) => (
              <FieldGroup
                key={field}
                control={editing ? control(field) : undefined}
                name={field}
                label={translateUi(label)}
                gap="$xs"
              >
                <YStack gap="$xs">
                  {editing ? (
                    <>
                      <Label htmlFor={`person-${field}`}>{translateUi(label)}</Label>
                      {field === 'nationality' ? (
                        // The ISO code is stored; staff pick a country by its name, like the guest declaration.
                        <SelectField
                          ref={control(field)}
                          id={`person-${field}`}
                          accessibilityLabel={translateUi(label)}
                          value={display.nationality}
                          options={[
                            ...(display.nationality ? [] : [{ value: '', label: translateUi('Chọn quốc tịch') }]),
                            ...countryOptions(getUiDateLocale(), display.nationality),
                          ]}
                          onValueChange={(value) => change('nationality', value)}
                          disabled={save.isPending}
                        />
                      ) : field === 'documentType' ? (
                        <SelectField
                          ref={control(field)}
                          id={`person-${field}`}
                          accessibilityLabel={translateUi(label)}
                          value={documentTypeOf(display)}
                          options={documentTypesFor(display.nationality).map((type) => ({
                            value: type,
                            label: documentLabel(type),
                          }))}
                          onValueChange={(value) => change('documentType', value as DocumentType)}
                          disabled={save.isPending || documentTypesFor(display.nationality).length < 2}
                        />
                      ) : (
                        <Input
                          ref={control(field)}
                          id={`person-${field}`}
                          value={display[field]}
                          disabled={save.isPending}
                          onChangeText={(value) => change(field, value)}
                          autoComplete="off"
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <Text muted fontSize={12}>
                        {translateUi(label)}
                      </Text>
                      <Text style={{ overflowWrap: 'anywhere' }}>
                        {(field === 'nationality'
                          ? countryName(display.nationality, getUiDateLocale())
                          : field === 'documentType'
                            ? display.documentNumber && documentLabel(documentTypeOf(display))
                            : display[field]) || translateUi('Chưa cung cấp')}
                      </Text>
                    </>
                  )}
                </YStack>
              </FieldGroup>
            ))}
            <FieldGroup
              control={editing ? birthDatePicker : undefined}
              name="dateOfBirth"
              label={translateUi('Ngày sinh')}
              gap="$xs"
            >
              <YStack gap="$xs">
                <Text muted fontSize={12}>
                  {translateUi('Ngày sinh')}
                </Text>
                {editing ? (
                  <DatePicker
                    ref={birthDatePicker}
                    label={translateUi('Ngày sinh')}
                    value={display.dateOfBirth}
                    onValueChange={(value) => change('dateOfBirth', value)}
                    disabled={save.isPending}
                  />
                ) : (
                  <Text>
                    {display.dateOfBirth ? formatBusinessDate(display.dateOfBirth) : translateUi('Chưa cung cấp')}
                  </Text>
                )}
              </YStack>
            </FieldGroup>
            <YStack gap="$xs">
              <Text muted fontSize={12}>
                {translateUi('Giới tính')}
              </Text>
              {editing ? (
                <SelectField
                  accessibilityLabel={translateUi('Giới tính')}
                  value={display.gender ?? ''}
                  options={(['', 'male', 'female', 'other'] as const).map((value) => ({
                    value,
                    label: gender(value || null),
                  }))}
                  onValueChange={(value) => change('gender', value || null)}
                  disabled={save.isPending}
                />
              ) : (
                <Text>{gender(display.gender)}</Text>
              )}
            </YStack>
            <ContentDialogActions>
              {editing ? (
                <XStack gap="$sm" flexWrap="wrap">
                  <Button
                    intent="outline"
                    disabled={save.isPending}
                    onPress={() => {
                      setDraft(baseline);
                      setEditing(false);
                      form.reset();
                      save.reset();
                    }}
                  >
                    {translateUi('Hủy chỉnh sửa')}
                  </Button>
                  <Form.Submit requireDirty disabled={!canEdit}>
                    {translateUi(save.isPending ? 'Đang lưu…' : 'Lưu thay đổi')}
                  </Form.Submit>
                </XStack>
              ) : (
                canEdit && (
                  <Button
                    onPress={() => {
                      const next = personDraftFromIdentity(identity);
                      setDraft(next);
                      setBaseline(next);
                      setEditing(true);
                      onEdit?.();
                    }}
                  >
                    {translateUi('Chỉnh sửa')}
                  </Button>
                )
              )}
            </ContentDialogActions>
          </YStack>
        </Form>
      )}
    </ContentDialog>
  );
}
