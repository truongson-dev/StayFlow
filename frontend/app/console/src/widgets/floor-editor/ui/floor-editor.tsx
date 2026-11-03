import { DesktopOverlayClose, useDraftChanges, StepperField } from '@di/ui/desktop.web';
import { useState } from 'react';
import { ToastNotice, Button, Form, FormField, useForm } from '@di/ui';
import { DesktopOverlay } from '@di/ui/desktop.web';
import type { Floor } from '@repo/entities/property';
import { floorFieldErrors, floorFieldOrder, type FloorInput } from '@repo/features/configure-floor';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

export function FloorEditor({
  floor,
  nextSortOrder,
  takenCodes,
  busy,
  error,
  mode,
  onSave,
  onClose,
}: {
  floor: Floor | null;
  /** Order suggested for a new floor: one above the highest existing floor. */
  nextSortOrder: number;
  /** Codes of every other item of the hotel, discontinued ones included: the code stays unique per hotel. */
  takenCodes: readonly string[];
  busy: boolean;
  error?: string;
  /** A drawer by default; a dialog over another overlay, which then stays in view behind it. */
  mode?: 'drawer' | 'dialog';
  onSave: (input: FloorInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [input, setInput] = useState({
    code: floor?.code ?? '',
    name: floor?.name ?? '',
    sortOrder: floor?.sortOrder ?? nextSortOrder,
  });
  const dirty = useDraftChanges(input);
  const form = useForm({
    errors: translateFieldErrors(floorFieldErrors(input, takenCodes), message),
    order: floorFieldOrder,
    values: input,
    busy,
  });
  const save = () => onSave({ ...input, code: input.code.trim(), name: input.name.trim() });
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        mode={mode}
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={floor ? t('Chỉnh sửa {0}', floor.name) : t('Thêm tầng')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu tầng')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          disabled={busy}
          appearance="comfortable"
          label={t('Mã tầng')}
          placeholder={t('Ví dụ: T3')}
          hint={t('Mã ngắn để nhận diện, không trùng với tầng khác.')}
          name="code"
          required
          initialValue={input.code}
          onChange={(code) => setInput((current) => ({ ...current, code }))}
        />
        <FormField
          disabled={busy}
          appearance="comfortable"
          label={t('Tên tầng')}
          placeholder={t('Ví dụ: Tầng 3')}
          name="name"
          required
          initialValue={input.name}
          onChange={(name) => setInput((current) => ({ ...current, name }))}
        />
        <StepperField
          label={t('Thứ tự hiển thị')}
          hint={t('Tầng có số nhỏ hơn hiện trước. Dùng số âm cho tầng hầm.')}
          min={-99}
          value={input.sortOrder}
          disabled={busy}
          onChange={(sortOrder) => setInput((current) => ({ ...current, sortOrder }))}
        />
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
