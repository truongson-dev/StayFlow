import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { useEffect, useRef, type ComponentRef } from 'react';
import { Button, FieldGroup, Form, Text, YStack, MultilineInput, useForm } from '@di/ui';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import {
  taskDeferralFieldErrors,
  taskDeferralFieldOrder,
  type useTaskDeferral,
} from '@repo/features/change-task-deferral';
import { translateFieldErrors } from '@repo/shared/lib';
import { translateMessage, translateUi } from '@/shared/lib';

export function TaskDeferralDialog({
  form,
  busy,
  errorText,
}: {
  form: ReturnType<typeof useTaskDeferral>;
  busy: boolean;
  errorText: (error: unknown) => string;
}) {
  const t = translateUi;
  const reasonInput = useRef<ComponentRef<typeof MultilineInput>>(null);
  const validation = useForm({
    errors: translateFieldErrors(taskDeferralFieldErrors({ reason: form.reason }), translateMessage),
    order: taskDeferralFieldOrder,
    busy,
  });
  const { reset } = validation;
  // The dialog stays mounted between tasks: each opening starts without shown problems.
  useEffect(() => reset(), [form.snapshot, reset]);
  if (!form.snapshot) return null;
  const resuming = Boolean(form.snapshot.deferredUntil);
  return (
    <ContentDialog
      title={t(resuming ? 'Tiếp tục dọn phòng' : 'Tạm hoãn dọn phòng')}
      onClose={() => {
        if (!busy) form.close();
      }}
      closeLabel={t('Đóng')}
    >
      <Form form={validation} onSubmit={() => void form.submit()}>
        <YStack gap={12}>
          <Text>
            {t(
              resuming
                ? 'Công việc sẽ tiếp tục với người phụ trách hiện tại hoặc trở lại danh sách chờ nhận.'
                : 'Giữ nguyên công việc và bằng chứng. Thời gian hoãn không tính vào hạn xử lý.',
            )}
          </Text>
          {!resuming && (
            <YStack gap={8}>
              <Text>{t('Thời gian hoãn')}</Text>
              <YStack flexDirection="row" flexWrap="wrap" gap={8}>
                {[30, 60, 120, 240].map((minutes) => (
                  <Button
                    key={minutes}
                    flexGrow={1}
                    minWidth={96}
                    intent={form.minutes === minutes ? 'primary' : 'outline'}
                    disabled={busy}
                    onPress={() => form.setMinutes(minutes)}
                  >
                    {minutes} {t('phút')}
                  </Button>
                ))}
              </YStack>
            </YStack>
          )}
          <FieldGroup control={reasonInput} name="reason" label={t('Lý do (bắt buộc)')}>
            <MultilineInput
              ref={reasonInput}
              aria-label={t('Lý do (bắt buộc)')}
              placeholder={t('Lý do (bắt buộc)')}
              value={form.reason}
              onChangeText={form.setReason}
              disabled={busy}
              maxLength={MAX_HANDOVER_REASON}
            />
          </FieldGroup>
          {form.error && <Text>{errorText(form.error)}</Text>}
          <ContentDialogActions>
            <Form.Submit>{t(form.pending ? 'Đang lưu…' : 'Xác nhận')}</Form.Submit>
          </ContentDialogActions>
        </YStack>
      </Form>
    </ContentDialog>
  );
}
