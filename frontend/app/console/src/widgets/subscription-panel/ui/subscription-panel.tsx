import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Field,
  FieldGroup,
  Form,
  Input,
  LoadFailedState,
  Text,
  ToastNotice,
  YStack,
  XStack,
  useForm,
} from '@di/ui';
import { DesktopOverlay, FilePickerButton } from '@di/ui/desktop.web';
import { paymentQrQueryOptions, type PaymentQr, type PaymentQrTarget } from '@repo/entities/subscription';
import {
  paymentQrFieldErrors,
  paymentQrFieldOrder,
  paymentQrMutationOptions,
  paymentQrSaveAction,
} from '@repo/features/manage-subscription';
import type { HttpClient } from '@repo/shared/api';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { readConsoleQrImage } from '@/shared/platform';

export function SubscriptionPanel({
  client,
  sessionScope,
  getScope,
  target,
  canManage = false,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  target: PaymentQrTarget;
  canManage?: boolean;
}) {
  const { t } = useConsoleText();
  const qr = useQuery(paymentQrQueryOptions(client, sessionScope, target));
  const [editing, setEditing] = useState<{ qr: PaymentQr | null } | null>(null);
  if (qr.isPending) return <Text muted>{t('Đang tải…')}</Text>;
  if (qr.isError)
    return <LoadFailedState message={t('Chưa tải được QR thanh toán.')} onRetry={() => void qr.refetch()} />;
  return (
    <YStack gap="$md" alignItems="flex-start">
      <Text variant="subtitle">{t('QR thanh toán')}</Text>
      {qr.data.qr ? (
        <>
          <Text>{qr.data.qr.label}</Text>
          <img
            src={qr.data.qr.imageDataUrl}
            alt={t('QR thanh toán')}
            width={240}
            height={240}
            style={{ objectFit: 'contain', maxWidth: '100%' }}
          />
        </>
      ) : (
        <Text muted>{t('Chưa cấu hình QR thanh toán.')}</Text>
      )}
      {canManage && target.kind !== 'property' && (
        <Button intent="link" onPress={() => setEditing({ qr: qr.data.qr })}>
          {t(qr.data.qr ? 'Sửa QR' : 'Thêm QR')}
        </Button>
      )}
      {canManage && editing && target.kind !== 'property' && (
        <QrEditor
          client={client}
          sessionScope={sessionScope}
          getScope={getScope}
          target={target}
          initial={editing.qr}
          onClose={() => setEditing(null)}
        />
      )}
    </YStack>
  );
}
function QrEditor({
  client,
  sessionScope,
  getScope,
  target,
  initial,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  getScope: () => string | null;
  target: Exclude<PaymentQrTarget, { kind: 'property' }>;
  initial: PaymentQr | null;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [label, setLabel] = useState(initial?.label ?? '');
  const [image, setImage] = useState(initial?.imageDataUrl ?? '');
  const [fileError, setFileError] = useState(false);
  const [reading, setReading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const action = useMutation(
    paymentQrMutationOptions({ client, queryClient: useQueryClient(), sessionScope, getScope, target }),
  );
  const busy = action.isPending || reading;
  const save = paymentQrSaveAction({ label, image, expectedRevision: initial?.revision ?? null });
  // Deleting asks for nothing; saving needs a name and a readable image.
  const form = useForm({
    errors: deleting ? {} : translateFieldErrors(paymentQrFieldErrors(save, fileError), message),
    order: paymentQrFieldOrder,
    busy,
  });
  function submit() {
    if (deleting && initial)
      action.mutate({ kind: 'delete', expectedRevision: initial.revision }, { onSuccess: onClose });
    else action.mutate(save, { onSuccess: onClose });
  }
  return (
    <Form form={form} onSubmit={submit}>
      <DesktopOverlay
        mode="dialog"
        title={t(deleting ? 'Xóa QR thanh toán' : 'QR thanh toán')}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={onClose}>
              {t('Đóng')}
            </Button>
            <Form.Submit intent={deleting ? 'danger' : 'primary'}>{t(deleting ? 'Xóa QR' : 'Lưu QR')}</Form.Submit>
          </>
        }
      >
        {deleting ? (
          <Text>{t('QR này sẽ không còn hiển thị cho khách hàng. Gói đang dùng không thay đổi.')}</Text>
        ) : (
          <YStack gap="$md">
            <Field label={t('Tên hiển thị')} name="label">
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  value={label}
                  onChangeText={setLabel}
                  maxLength={120}
                  disabled={busy}
                />
              )}
            </Field>
            {image && (
              <img
                src={image}
                alt={t('Xem trước QR')}
                width={240}
                height={240}
                style={{ objectFit: 'contain', maxWidth: '100%' }}
              />
            )}
            <FieldGroup name="image" label={t('Ảnh QR')}>
              <FilePickerButton
                disabled={busy}
                accept="image/png,image/jpeg"
                onFiles={(files) => {
                  const file = files?.[0];
                  if (!file) return;
                  if (files.length !== 1) {
                    setFileError(true);
                    return;
                  }
                  setReading(true);
                  setFileError(false);
                  void readConsoleQrImage(file)
                    .then(setImage)
                    .catch(() => setFileError(true))
                    .finally(() => setReading(false));
                }}
              />
            </FieldGroup>
            <Text muted>{t('Chọn 1 ảnh PNG hoặc JPEG · tối đa 1 MB · 2048 × 2048 px.')}</Text>
            {fileError && (
              <ToastNotice tone="error" eventKey={fileError}>
                {t('Ảnh QR không hợp lệ. Hãy chọn lại ảnh PNG hoặc JPEG dưới 1 MB.')}
              </ToastNotice>
            )}
            {initial && (
              <XStack>
                <Button intent="link" disabled={busy} onPress={() => setDeleting(true)}>
                  {t('Xóa QR')}
                </Button>
              </XStack>
            )}
          </YStack>
        )}
        {action.isError && (
          <ToastNotice tone="error" eventKey={action.error}>
            {message(requestError(action.error))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
