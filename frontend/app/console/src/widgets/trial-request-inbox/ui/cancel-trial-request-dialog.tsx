import { useState } from 'react';
import { Button, Form, FormField, Text, useForm } from '@di/ui';
import { ChoiceField, DesktopOverlay } from '@di/ui/desktop.web';
import {
  trialRequestCancelReasonSchema,
  type TrialRequest,
  type TrialRequestCancelReason,
} from '@repo/entities/trial-request';
import { trialCancelFieldErrors, trialCancelFieldOrder } from '@repo/features/manage-trial-request';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { trialRequestCancelReasonLabels } from '../model/presentation';

/** Cancelling names why; the description stays with the holding Agency and Admin and never reaches the visitor. */
export function CancelTrialRequestDialog({
  request,
  busy,
  onConfirm,
  onClose,
}: {
  request: TrialRequest;
  busy: boolean;
  onConfirm: (cancelReason: TrialRequestCancelReason, cancelNote: string | null) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const selected = trialRequestCancelReasonSchema.safeParse(reason).data;
  const description = note.trim();
  const form = useForm({
    errors: translateFieldErrors(trialCancelFieldErrors({ reason, note }), message),
    order: trialCancelFieldOrder,
    busy,
  });
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Form form={form} onSubmit={() => selected && onConfirm(selected, description || null)}>
      <DesktopOverlay
        mode="dialog"
        title={t('Hủy đăng ký của {0}?', request.fullName)}
        onClose={close}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={close}>
              {t('Không')}
            </Button>
            <Form.Submit intent="danger">{t('Xác nhận hủy')}</Form.Submit>
          </>
        }
      >
        <Text>{t('Đăng ký sẽ chuyển sang Đã hủy và không thể nhận lại.')}</Text>
        <ChoiceField
          label={t('Lý do hủy')}
          name="reason"
          required
          value={reason}
          disabled={busy}
          onValueChange={setReason}
          options={[
            { value: '', label: t('Chọn lý do hủy') },
            ...trialRequestCancelReasonSchema.options.map((value) => ({
              value,
              label: t(trialRequestCancelReasonLabels[value]),
            })),
          ]}
        />
        <FormField
          appearance="comfortable"
          multiline
          required={selected === 'OTHER'}
          disabled={busy}
          label={t('Mô tả')}
          name="note"
          hint={t('Chỉ đối tác phụ trách và Admin xem được, không gửi cho khách.')}
          onChange={setNote}
        />
        {selected && (
          <Text muted>
            {selected === 'INVALID'
              ? t('Khách sẽ không nhận được email thông báo.')
              : t('Khách sẽ nhận email thông báo hủy theo lý do đã chọn.')}
          </Text>
        )}
      </DesktopOverlay>
    </Form>
  );
}
