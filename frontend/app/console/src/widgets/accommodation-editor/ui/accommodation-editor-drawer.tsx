import type { HttpClient } from '@repo/shared/api';
import type { Accommodation } from '@repo/entities/property';
import { ToastNotice, Button, Form, FormField, useForm } from '@di/ui';
import { accommodationFieldErrors, accommodationFieldOrder } from '@repo/features/update-accommodation';
import { translateFieldErrors } from '@repo/shared/lib';
import { ChoiceField, DesktopOverlay, DesktopOverlayClose } from '@di/ui/desktop.web';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { useAccommodationForm, type AccommodationInput } from '../model/use-accommodation-form';

/**
 * R6-web-09: the edit mode of a hotel opened from a list. It replaces the detail drawer at form width; cancelling
 * goes back to the details and a save returns there with the refreshed hotel.
 */
export function AccommodationEditorDrawer({
  client,
  sessionScope,
  getScope,
  accommodation,
  onCancel,
  onSaved,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodation: Accommodation;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { t, message } = useConsoleText();
  const form = useAccommodationForm({ client, sessionScope, getScope, accommodation });
  const { input, mutation } = form;
  const busy = mutation.isPending;
  const cancel = () => {
    if (!busy) onCancel();
  };
  const validation = useForm({
    errors: translateFieldErrors(accommodationFieldErrors(input), message),
    order: accommodationFieldOrder,
    busy,
    dirty: form.dirty,
  });
  const field = (key: keyof AccommodationInput, label: string, required = false) => (
    <FormField
      appearance="comfortable"
      label={label}
      name={key}
      required={required}
      disabled={busy}
      initialValue={input[key]}
      onChange={(value) => form.update(key, value)}
    />
  );
  return (
    <Form form={validation} onSubmit={() => mutation.mutate(form.submitted(), { onSuccess: onSaved })}>
      <DesktopOverlay
        isDirty={form.dirty}
        closeDisabled={busy}
        size="form"
        showClose
        title={t('Sửa khách sạn')}
        onClose={cancel}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={cancel}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} requireDirty busyLabel={t('Đang lưu…')}>
              {t('Lưu thay đổi')}
            </Form.Submit>
          </>
        }
      >
        {field('name', t('Tên khách sạn'), true)}
        {field('code', t('Mã khách sạn'), true)}
        <ChoiceField
          label={t('Mô hình')}
          disabled={busy}
          value={input.type}
          options={form.models.map((option) => ({ ...option, label: t(option.label) }))}
          onValueChange={(value) => form.update('type', value)}
        />
        {field('address', t('Địa chỉ'))}
        {field('email', t('Email'))}
        {field('hotline', t('Hotline'))}
        <ChoiceField
          label={t('Múi giờ')}
          disabled={busy}
          value={input.timeZone}
          options={form.zones}
          onValueChange={(value) => form.update('timeZone', value)}
        />
        {mutation.isError && (
          <ToastNotice tone="error" eventKey={mutation.error}>
            {message(requestError(mutation.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
