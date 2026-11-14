import {
  Button,
  DateField,
  Field,
  Form,
  Input,
  LoadFailedState,
  SelectField,
  Text,
  ToastNotice,
  Trash2,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { ErasePersonDialog } from '@di/ui/erase-person-dialog.web';
import { apiErrorField } from '@repo/shared/api';
import { countryOptions, translateFieldErrors, zonedDate } from '@repo/shared/lib';
import {
  correctionFields,
  correctionFieldErrors,
  identityCorrectionControls,
  identityDocumentRows,
  useGuestIdentityCorrection,
  type CorrectGuestIdentityDependencies,
  type CorrectionField,
} from '@repo/features/correct-guest-identity';
import { ContentDialog } from '@di/ui/option-dialog.web';
import {
  getUiDateLocale,
  translateUi as t,
  translateMessage as message,
  useErrorText,
  useUiLanguage,
} from '@/shared/lib';

/** Document data and edits are mounted only for this explicit staff view and cleared on close. */
export function GuestIdentityDialog({
  dependencies,
  identityId,
  canEdit,
  externalPms,
  timeZone,
  onClose,
}: {
  dependencies: CorrectGuestIdentityDependencies;
  identityId: string;
  canEdit: boolean;
  externalPms: boolean;
  timeZone: string;
  onClose: () => void;
}) {
  useUiLanguage();
  const intl = getUiDateLocale();
  const errorText = useErrorText();
  const editor = useGuestIdentityCorrection(dependencies, identityId);
  const { query, draft } = editor;
  const editing = editor.editing && canEdit && editor.writable;
  const today = zonedDate(Date.now(), timeZone);
  const errors =
    editing && draft && query.data
      ? translateFieldErrors(correctionFieldErrors(draft, query.data.role, today, editor.reason), message)
      : {};
  const serverField = correctionFields.find(
    (field) => field === apiErrorField(editor.save.error)?.replace(/^person\./, ''),
  );
  const form = useForm<CorrectionField>({
    errors,
    order: correctionFields,
    busy: editor.save.isPending,
    values: { ...draft, reason: editor.reason },
    server: editor.save.error ? { field: serverField, message: errorText(editor.save.error) } : null,
  });
  const actions = editing ? (
    <XStack gap={12} width="100%">
      <Button
        flex={1}
        intent="secondary"
        disabled={editor.save.isPending}
        onPress={() => {
          editor.cancelEdit();
          form.reset();
        }}
      >
        {t('Hủy')}
      </Button>
      <Form.Submit flex={1} busyLabel={t('Đang lưu…')}>
        {t('Lưu')}
      </Form.Submit>
    </XStack>
  ) : editor.writable && canEdit ? (
    <XStack justifyContent="space-between" alignItems="center" gap={12}>
      <Button intent="ghost" color="$actionDangerTextThemed" onPress={editor.startErase}>
        <Trash2 size={18} color="$actionDangerTextThemed" />
        {t('Xóa thông tin khách')}
      </Button>
      <Button
        onPress={() => {
          editor.startEdit();
          form.reset();
        }}
      >
        {t('Sửa')}
      </Button>
    </XStack>
  ) : null;
  const body = (
    <YStack gap={16} minWidth={0}>
      {editor.purged ? (
        <Text>{t('Dữ liệu giấy tờ đã được xóa.')}</Text>
      ) : query.isPending ? (
        <Text>{t('Đang tải giấy tờ…')}</Text>
      ) : query.isError ? (
        <>
          <ToastNotice eventKey={query.error}>{errorText(query.error)}</ToastNotice>
          <LoadFailedState message={t('Chưa tải được giấy tờ.')} onRetry={() => void query.refetch()} />
        </>
      ) : editing && draft ? (
        <>
          {identityCorrectionControls(draft, editor.setDraft).map((field) => {
            if (field.kind === 'date')
              return (
                <DateField
                  key={field.name}
                  name={field.name}
                  label={t(field.label)}
                  min="1900-01-01"
                  max={today}
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={editor.save.isPending}
                  required
                />
              );
            if (field.kind === 'text')
              return (
                <Field key={field.name} name={field.name} label={t(field.label)}>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      value={field.value}
                      onChangeText={field.onChange}
                      autoComplete="off"
                      maxLength={field.maxLength}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      disabled={editor.save.isPending}
                    />
                  )}
                </Field>
              );
            if (field.kind === 'country')
              return (
                <Field key={field.name} name={field.name} label={t(field.label)}>
                  {({ id, describedBy, invalid }) => (
                    <SelectField
                      id={id}
                      value={field.value}
                      options={countryOptions(intl, field.value)}
                      onValueChange={field.onChange}
                      describedBy={describedBy}
                      invalid={invalid}
                      disabled={editor.save.isPending}
                    />
                  )}
                </Field>
              );
            return (
              <Field key={field.name} name={field.name} label={t(field.label)}>
                {({ id, describedBy, invalid }) =>
                  field.name === 'gender' ? (
                    <SelectField
                      id={id}
                      value={field.value}
                      options={field.options.map((option) => ({ ...option, label: t(option.label) }))}
                      onValueChange={field.onChange}
                      describedBy={describedBy}
                      invalid={invalid}
                      disabled={editor.save.isPending}
                    />
                  ) : (
                    <SelectField
                      id={id}
                      value={field.value}
                      options={field.options.map((option) => ({ ...option, label: t(option.label) }))}
                      onValueChange={field.onChange}
                      describedBy={describedBy}
                      invalid={invalid}
                      disabled={editor.save.isPending}
                    />
                  )
                }
              </Field>
            );
          })}
          <Field
            name="reason"
            label={t('Lý do sửa')}
            required
            hint={t('Tối đa 200 ký tự. Không nhập số giấy tờ vào lý do sửa.')}
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                multiline
                minHeight={80}
                value={editor.reason}
                onChangeText={editor.setReason}
                autoComplete="off"
                maxLength={200}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                disabled={editor.save.isPending}
              />
            )}
          </Field>
          {editor.save.error && !serverField && (
            <ToastNotice eventKey={editor.save.error}>{errorText(editor.save.error)}</ToastNotice>
          )}
        </>
      ) : query.data?.person ? (
        <YStack gap={0}>
          {identityDocumentRows(query.data, intl).map((row) => (
            <XStack
              key={row.label}
              gap={16}
              justifyContent="space-between"
              paddingVertical={14}
              borderBottomWidth={1}
              borderColor="$borderColor"
              minWidth={0}
            >
              <Text color="$muted" flexShrink={0}>
                {t(row.label)}
              </Text>
              <Text flexShrink={1} textAlign="right" selectable>
                {row.value == null ? '—' : row.translate ? t(row.value) : row.value}
              </Text>
            </XStack>
          ))}
        </YStack>
      ) : (
        <Text>{t('Dữ liệu giấy tờ đã được xóa.')}</Text>
      )}
      {editor.saved && !editing && (
        <Text role="status">
          {t('Đã lưu giấy tờ.')}
          {externalPms ? ' ' + t('Vui lòng cập nhật giấy tờ này trong PMS nữa.') : ''}
        </Text>
      )}
    </YStack>
  );
  return (
    <Form form={form} onSubmit={editor.submit}>
      <ContentDialog
        title={t(editing ? 'Sửa giấy tờ khách' : 'Giấy tờ khách')}
        closeLabel={t('Đóng')}
        onClose={onClose}
        closePlacement="header"
        closeDisabled={editor.save.isPending}
        maxWidth={480}
        footer={actions}
      >
        {body}
      </ContentDialog>
      {editor.confirmingErase && (
        <ErasePersonDialog
          title={t('Xóa thông tin khách?')}
          description={t('Dành cho khách yêu cầu xóa thông tin cá nhân của mình.')}
          warning={t('Không thể khôi phục sau khi xóa.')}
          confirmLabel={t('Xóa thông tin')}
          busyLabel={t('Đang xóa…')}
          cancelLabel={t('Hủy')}
          busy={editor.erase.isPending}
          notice={
            editor.erase.error && (
              <ToastNotice eventKey={editor.erase.error}>{errorText(editor.erase.error)}</ToastNotice>
            )
          }
          onConfirm={editor.confirmErase}
          onCancel={editor.cancelErase}
        />
      )}
    </Form>
  );
}
