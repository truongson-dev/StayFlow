import { ContentDialog } from '@di/ui/option-dialog.native';
import { Button, Field, FormScope, SelectField, Text, Stack, useForm } from '@di/ui';
import { MAX_HANDOVER_REASON } from '@repo/entities/task';
import {
  taskDeferralFieldErrors,
  taskDeferralFieldOrder,
  type useTaskDeferral,
} from '@repo/features/change-task-deferral';
import { translateFieldErrors } from '@repo/shared/lib';
import { useEffect } from 'react';
import { useMobileText } from '../../../shared/lib';
import { NoteInput } from './note-input';

export function TaskDeferralDialog({
  form,
  busy,
  errorText,
}: {
  form: ReturnType<typeof useTaskDeferral>;
  busy: boolean;
  errorText: (error: unknown) => string;
}) {
  const { t, message } = useMobileText();
  const validation = useForm({
    errors: translateFieldErrors(taskDeferralFieldErrors({ reason: form.reason }), message),
    order: taskDeferralFieldOrder,
    busy,
  });
  const { reset } = validation;
  // Every opening, for this or another task, starts without problems shown.
  useEffect(reset, [form.snapshot, reset]);
  if (!form.snapshot) return null;
  const resuming = Boolean(form.snapshot.deferredUntil);
  return (
    <FormScope form={validation}>
      <ContentDialog
        title={resuming ? t('Tiếp tục dọn phòng') : t('Tạm hoãn dọn phòng')}
        onClose={() => {
          if (!busy) form.close();
        }}
        footer={
          <Button disabled={busy} onPress={() => validation.submit(() => void form.submit())}>
            {form.pending ? t('Đang lưu…') : t('Xác nhận')}
          </Button>
        }
      >
        <Stack gap={10}>
          <Text>
            {resuming
              ? t('Công việc sẽ tiếp tục với người phụ trách hiện tại hoặc trở lại danh sách chờ nhận.')
              : t('Giữ nguyên công việc và bằng chứng. Thời gian hoãn không tính vào hạn xử lý.')}
          </Text>
          {!resuming && (
            <Field label={t('Thời gian hoãn')}>
              {({ id }) => (
                <SelectField
                  id={id}
                  appearance="desktop"
                  accessibilityLabel={t('Thời gian hoãn')}
                  value={String(form.minutes)}
                  options={[30, 60, 120, 240].map((minutes) => ({
                    value: String(minutes),
                    label: `${minutes} ${t('phút')}`,
                  }))}
                  disabled={busy}
                  onValueChange={(value) => form.setMinutes(Number(value))}
                />
              )}
            </Field>
          )}
          <NoteInput
            name="reason"
            label={t('Lý do (bắt buộc)')}
            placeholder={t('Lý do (bắt buộc)')}
            value={form.reason}
            onChangeText={form.setReason}
            disabled={busy}
            maxLength={MAX_HANDOVER_REASON}
          />
          {form.error && <Text>{errorText(form.error)}</Text>}
        </Stack>
      </ContentDialog>
    </FormScope>
  );
}
