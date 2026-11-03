import { DesktopOverlayClose, useDraftChanges, StepperField } from '@di/ui/desktop.web';
import { useState } from 'react';
import { ToastNotice, Button, Form, FormField, useForm } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import type { Channel } from '@repo/entities/conversation';
import { channelFieldErrors, channelFieldOrder, type CreateChannelInput } from '@repo/features/create-channel';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

export function ChannelEditor({
  channel,
  nextSortOrder,
  busy,
  error,
  onSave,
  onClose,
}: {
  channel: Channel | null;
  /** Order suggested for a new channel: one above the highest existing channel. */
  nextSortOrder: number;
  busy: boolean;
  error?: string;
  onSave: (input: CreateChannelInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [input, setInput] = useState({
    name: channel?.name ?? '',
    description: channel?.description ?? '',
    sortOrder: channel?.sortOrder ?? nextSortOrder,
  });
  // Update replaces all metadata, so create and update send the same full shape.
  const payload = { ...input, name: input.name.trim(), description: input.description.trim() || null };
  const dirty = useDraftChanges(input);
  const form = useForm({
    errors: translateFieldErrors(channelFieldErrors(payload), message),
    order: channelFieldOrder,
    values: input,
    busy,
  });
  return (
    <Form form={form} onSubmit={() => onSave(payload)}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={channel ? t('Chỉnh sửa {0}', channel.name) : t('Thêm kênh')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu kênh')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          disabled={busy}
          appearance="comfortable"
          label={t('Tên kênh')}
          placeholder={t('Ví dụ: Lễ tân')}
          hint={t('Nhân viên thấy tên này trong danh sách kênh trên ứng dụng.')}
          name="name"
          required
          initialValue={input.name}
          onChange={(name) => setInput((current) => ({ ...current, name }))}
        />
        <FormField
          disabled={busy}
          appearance="comfortable"
          multiline
          label={t('Mô tả')}
          placeholder={t('Kênh dùng để làm gì, ai nên tham gia')}
          name="description"
          initialValue={input.description}
          onChange={(description) => setInput((current) => ({ ...current, description }))}
        />
        <StepperField
          label={t('Thứ tự hiển thị')}
          hint={t('Kênh có số nhỏ hơn hiện trước trên ứng dụng nhân viên.')}
          min={0}
          value={input.sortOrder}
          disabled={busy}
          onChange={(sortOrder) => setInput((current) => ({ ...current, sortOrder }))}
        />
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
