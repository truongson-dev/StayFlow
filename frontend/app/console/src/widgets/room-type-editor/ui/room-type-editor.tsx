import { DesktopOverlayClose, useDraftChanges, DesktopOverlay } from '@di/ui/desktop.web';
import { useState } from 'react';
import { ToastNotice, Button, Form, FormField, FormGrid, FormSection, Text, useForm } from '@di/ui';
import type { RoomType } from '@repo/entities/property';
import {
  roomTypeCapacityFields,
  roomTypeDraft,
  roomTypeFieldErrors,
  roomTypeFieldOrder,
  roomTypeInput,
  setStandardCapacity,
  type RoomTypeCapacityField,
  type RoomTypeInput,
} from '@repo/features/configure-room-type';
import {
  roomRateFieldCopy,
  roomRateFieldErrors,
  roomRateFieldOrder,
  roomRateInput,
  type RoomRateField,
  type RoomRateInput,
} from '@repo/features/configure-room-rate';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

const capacityLabels: Record<RoomTypeCapacityField, string> = {
  standardAdult: 'Người lớn tiêu chuẩn',
  standardChildren: 'Trẻ em tiêu chuẩn',
  maxAdult: 'Người lớn tối đa',
  maxChildren: 'Trẻ em tối đa',
};

/** What the editor hands over: the room type, and the prices that must be saved with it when a new one is priced. */
export interface RoomTypeSave {
  input: RoomTypeInput;
  rate?: RoomRateInput;
}

export function RoomTypeEditor({
  roomType,
  takenCodes,
  busy,
  error,
  mode,
  pricing = false,
  created,
  onSave,
  onClose,
}: {
  roomType: RoomType | null;
  /** Codes of every other item of the hotel, discontinued ones included: the code stays unique per hotel. */
  takenCodes: readonly string[];
  busy: boolean;
  error?: string;
  /** A drawer by default; a dialog over another overlay, which then stays in view behind it. */
  mode?: 'drawer' | 'dialog';
  /**
   * A new room type is saved with its four prices, because a room type without a price cannot be booked. Only the
   * caller knows whether this hotel keeps prices in StayFlow and whether the viewer may set them.
   */
  pricing?: boolean;
  /** The room type a first save already created while its prices were refused: it is kept and only the prices retry. */
  created?: RoomType;
  onSave: (save: RoomTypeSave) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [draft, setDraft] = useState(() => roomTypeDraft(roomType));
  const [prices, setPrices] = useState<Record<RoomRateField, string>>({
    priceDay: '',
    priceOvernight: '',
    priceFirstHour: '',
    priceExtraHour: '',
  });
  const priced = pricing && !roomType;
  // The saved room type is not edited again here, and its own code is taken by now: only the prices are still open.
  const locked = created !== undefined;
  const dirty = useDraftChanges({ draft, prices });
  const form = useForm({
    errors: translateFieldErrors(
      { ...(locked ? {} : roomTypeFieldErrors(draft, takenCodes)), ...(priced ? roomRateFieldErrors(prices) : {}) },
      message,
    ),
    order: [...roomTypeFieldOrder, ...(priced ? roomRateFieldOrder : [])],
    values: { ...draft, ...prices },
    busy,
  });
  const save = () => onSave({ input: roomTypeInput(draft), rate: priced ? roomRateInput(prices) : undefined });
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        mode={mode}
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={roomType ? t('Chỉnh sửa hạng phòng {0}', roomType.name) : t('Thêm hạng phòng')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu hạng phòng')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          disabled={busy || locked}
          appearance="comfortable"
          label={t('Mã hạng phòng')}
          placeholder={t('Ví dụ: DLX')}
          hint={t('Mã ngắn để nhận diện, không trùng với hạng phòng khác.')}
          name="code"
          required
          initialValue={draft.code}
          onChange={(code) => setDraft((current) => ({ ...current, code }))}
        />
        <FormField
          disabled={busy || locked}
          appearance="comfortable"
          label={t('Tên hạng phòng')}
          placeholder={t('Ví dụ: Deluxe hướng biển')}
          name="name"
          required
          initialValue={draft.name}
          onChange={(name) => setDraft((current) => ({ ...current, name }))}
        />
        <FormSection title={t('Sức chứa')}>
          <FormGrid columns={2} minColumnWidth={140} gap={16} rowGap={16} responsive>
            {roomTypeCapacityFields.map((field) => (
              <FormField
                key={field}
                disabled={busy || locked}
                appearance="comfortable"
                required
                label={t(capacityLabels[field])}
                name={field}
                value={draft[field]}
                onChange={(text) =>
                  setDraft((current) =>
                    field === 'standardAdult' || field === 'standardChildren'
                      ? setStandardCapacity(current, field, text)
                      : { ...current, [field]: text },
                  )
                }
              />
            ))}
          </FormGrid>
          <Text fontSize={12} lineHeight={16} color="$muted">
            {t('Tối đa là số khách khi kê thêm giường, nệm phụ.')}
          </Text>
        </FormSection>
        {priced && (
          <FormSection
            title={t('Giá phòng')}
            description={
              created
                ? t('Hạng phòng {0} đã được tạo, chỉ còn giá chưa lưu được. Bấm Lưu để thử lại.', created.name)
                : t('Đơn vị VND. Có giá thì hạng phòng mới đặt được.')
            }
          >
            <FormGrid columns={2} minColumnWidth={140} gap={16} rowGap={16} responsive>
              {roomRateFieldOrder.map((field) => (
                <FormField
                  key={field}
                  disabled={busy}
                  appearance="comfortable"
                  required
                  label={t(roomRateFieldCopy[field].label)}
                  placeholder={t('Ví dụ: 500000')}
                  name={field}
                  initialValue={prices[field]}
                  onChange={(text) => setPrices((current) => ({ ...current, [field]: text }))}
                />
              ))}
            </FormGrid>
          </FormSection>
        )}
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
