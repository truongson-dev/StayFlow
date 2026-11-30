import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { useRef, useState, type ComponentRef } from 'react';
import { FieldGroup, Form, MultilineInput, Text, YStack, useForm } from '@di/ui';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import { closeGuestRequestFieldErrors, closeGuestRequestFieldOrder } from '@repo/features/close-guest-request';
import { translateFieldErrors } from '@repo/shared/lib';
import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';

/**
 * Reception closes a guest request the hotel will not serve and must say why (TASK_REASON_REQUIRED). The guest sees
 * the request closed by the hotel, never the reason.
 */
export function TaskClose({ busy, onClose }: { busy: boolean; onClose: (reason: string) => Promise<unknown> }) {
  useUiLanguage();
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const reasonInput = useRef<ComponentRef<typeof MultilineInput>>(null);
  const form = useForm({
    errors: translateFieldErrors(closeGuestRequestFieldErrors({ reason }), translateMessage),
    order: closeGuestRequestFieldOrder,
    busy,
  });
  async function close() {
    if (busy || submitting.current) return;
    submitting.current = true;
    setPending(true);
    try {
      await onClose(reason);
      setReason('');
      form.reset();
    } catch {
      // The page shows the error and refreshes the task; the reason stays for another try.
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  const heading = translateUi('Hủy yêu cầu của khách');
  return (
    <Form form={form} onSubmit={() => void close()}>
      <YStack gap={10} role="region" aria-label={heading}>
        <Text variant="subtitle" fontWeight="700">
          {heading}
        </Text>
        <Text variant="caption" color="$operationsTextMutedThemed">
          {translateUi('Khách chỉ thấy yêu cầu đã bị khách sạn hủy, không thấy lý do.')}
        </Text>
        <FieldGroup control={reasonInput} name="reason" label={translateUi('Lý do hủy')}>
          <MultilineInput
            ref={reasonInput}
            value={reason}
            onChangeText={setReason}
            disabled={busy}
            maxLength={MAX_HANDOVER_REASON}
            placeholder={translateUi('Lý do (bắt buộc)')}
            aria-label={translateUi('Lý do hủy')}
          />
        </FieldGroup>
        <ContentDialogActions>
          <Form.Submit intent="danger">{translateUi(pending ? 'Đang hủy yêu cầu…' : 'Hủy yêu cầu')}</Form.Submit>
        </ContentDialogActions>
      </YStack>
    </Form>
  );
}
