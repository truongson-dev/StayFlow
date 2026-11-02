import { useState } from 'react';
import { ToastNotice, Button, Form, FormField, useForm } from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, DesktopOverlay } from '@di/ui/desktop.web';
import type { RoomTypeRate } from '@repo/entities/pricing';
import {
  roomRateFieldCopy,
  roomRateFieldErrors,
  roomRateFieldOrder,
  roomRateInput,
  type RoomRateInput,
} from '@repo/features/configure-room-rate';
import { useConsoleText } from '@/shared/i18n';
import { translateFieldErrors } from '@repo/shared/lib';

type PriceKey = (typeof roomRateFieldOrder)[number];

/** Edits the four prices of one room type; all are required, in whole dong. */
export function RateEditor({
  roomType,
  busy,
  error,
  onSave,
  onClose,
}: {
  roomType: RoomTypeRate;
  busy: boolean;
  error?: string;
  onSave: (input: RoomRateInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [text, setText] = useState<Record<PriceKey, string>>(() => ({
    priceDay: String(roomType.rate?.priceDay ?? ''),
    priceOvernight: String(roomType.rate?.priceOvernight ?? ''),
    priceFirstHour: String(roomType.rate?.priceFirstHour ?? ''),
    priceExtraHour: String(roomType.rate?.priceExtraHour ?? ''),
  }));
  const dirty = useDraftChanges(text);
  const form = useForm({
    errors: translateFieldErrors(roomRateFieldErrors(text), message),
    order: roomRateFieldOrder,
    values: text,
    busy,
  });
  return (
    <Form form={form} onSubmit={() => onSave(roomRateInput(text))}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={t('Giá phòng {0}', roomType.roomTypeName)}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu giá phòng')}
            </Form.Submit>
          </>
        }
      >
        {roomRateFieldOrder.map((key) => (
          <FormField
            key={key}
            appearance="comfortable"
            disabled={busy}
            required
            label={t(roomRateFieldCopy[key].label)}
            hint={t(roomRateFieldCopy[key].hint)}
            placeholder={t('Ví dụ: 500000')}
            name={key}
            initialValue={text[key]}
            onChange={(value) => setText((current) => ({ ...current, [key]: value }))}
          />
        ))}
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
