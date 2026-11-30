import { useState } from 'react';
import { ToastNotice, Button, DateRangeField, Form, FormField, useForm } from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, ChoiceField, DesktopOverlay, StepperField } from '@di/ui/desktop.web';
import { MAX_SEASON_DELTA_PCT, MIN_SEASON_DELTA_PCT, type RoomTypeRate, type Season } from '@repo/entities/pricing';
import { seasonFieldErrors, seasonFieldOrder, type SeasonInput } from '@repo/features/manage-season';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';

/** Creates or edits a season: a business-date range that moves room prices by a percentage. */
export function SeasonEditor({
  season,
  roomTypes,
  busy,
  error,
  onSave,
  onClose,
}: {
  season: Season | null;
  roomTypes: readonly RoomTypeRate[];
  busy: boolean;
  error?: string;
  onSave: (input: SeasonInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [input, setInput] = useState<SeasonInput>(() => ({
    name: season?.name ?? '',
    roomTypeId: season?.roomTypeId ?? null,
    fromDate: season?.fromDate ?? '',
    toDate: season?.toDate ?? '',
    deltaPct: season?.deltaPct ?? 0,
    isActive: season?.isActive ?? true,
  }));
  const dirty = useDraftChanges(input);
  const form = useForm({
    errors: translateFieldErrors(seasonFieldErrors(input), message),
    order: seasonFieldOrder,
    busy,
  });
  return (
    <Form form={form} onSubmit={() => onSave(input)}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={season ? t('Chỉnh sửa giá mùa {0}', season.name) : t('Thêm giá mùa')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu giá mùa')}
            </Form.Submit>
          </>
        }
      >
        <FormField
          appearance="comfortable"
          disabled={busy}
          required
          label={t('Tên giá mùa')}
          placeholder={t('Ví dụ: Cao điểm hè')}
          name="name"
          initialValue={input.name}
          onChange={(name) => setInput((current) => ({ ...current, name }))}
        />
        <ChoiceField
          label={t('Áp dụng cho')}
          name="roomTypeId"
          value={input.roomTypeId ?? ''}
          onValueChange={(value) => setInput((current) => ({ ...current, roomTypeId: value || null }))}
          options={[
            { value: '', label: t('Tất cả hạng phòng') },
            ...roomTypes.map((type) => ({ value: type.roomTypeId, label: type.roomTypeName })),
          ]}
        />
        <DateRangeField
          label={t('Khoảng ngày áp dụng')}
          name="dates"
          required
          value={input.fromDate && input.toDate ? { start: input.fromDate, end: input.toDate } : null}
          onValueChange={(range) => setInput((current) => ({ ...current, fromDate: range.start, toDate: range.end }))}
        />
        <StepperField
          required
          label={t('Điều chỉnh giá (%)')}
          hint={t('Từ {0}% đến {1}%; số âm là giảm giá.', MIN_SEASON_DELTA_PCT, MAX_SEASON_DELTA_PCT)}
          min={MIN_SEASON_DELTA_PCT}
          max={MAX_SEASON_DELTA_PCT}
          value={input.deltaPct}
          disabled={busy}
          onChange={(deltaPct) => setInput((current) => ({ ...current, deltaPct }))}
        />
        <ChoiceField
          label={t('Trạng thái')}
          value={input.isActive ? 'on' : 'off'}
          onValueChange={(value) => setInput((current) => ({ ...current, isActive: value === 'on' }))}
          options={[
            { value: 'on', label: t('Đang áp dụng') },
            { value: 'off', label: t('Tạm dừng') },
          ]}
        />
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
      </DesktopOverlay>
    </Form>
  );
}
