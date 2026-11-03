import { useState } from 'react';
import { Button, Form, FormField, Text, ToastNotice, useForm } from '@di/ui';
import { ChoiceField, DesktopOverlay } from '@di/ui/desktop.web';
import type { Room, RoomStatus } from '@repo/entities/property';
import {
  roomStatusChangeFieldErrors,
  roomStatusChangeFieldOrder,
  type ChangeRoomStatusInput,
} from '@repo/features/change-room-status';
import { translateFieldErrors } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { roomStatusLabel } from '@/shared/lib';

export function RoomOperationalStatus({
  room,
  statuses,
  busy,
  error,
  onSave,
  onClose,
}: {
  room: Room;
  statuses: RoomStatus[];
  busy: boolean;
  error?: string;
  onSave: (input: ChangeRoomStatusInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [statusId, setStatusId] = useState('');
  const [reason, setReason] = useState('');
  const [leaving, setLeaving] = useState(false);
  const selected = statuses.find((status) => status.id === statusId);
  const form = useForm({
    errors: translateFieldErrors(
      roomStatusChangeFieldErrors(
        { id: room.id, statusId, expectedUpdatedAt: room.updatedAt, reason },
        { known: !!selected, currentStatusId: room.roomStatusId },
      ),
      message,
    ),
    order: roomStatusChangeFieldOrder,
    busy,
  });
  const close = () => {
    if (!busy) {
      if (statusId || reason.trim()) setLeaving(true);
      else onClose();
    }
  };
  return (
    <Form form={form} onSubmit={() => onSave({ id: room.id, statusId, expectedUpdatedAt: room.updatedAt, reason })}>
      <DesktopOverlay
        showClose
        title={t('Đổi trạng thái phòng {0}', room.code)}
        onClose={close}
        footer={
          <>
            <Button intent="outline" disabled={busy} onPress={close}>
              {t('Hủy')}
            </Button>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Xác nhận thay đổi')}
            </Form.Submit>
          </>
        }
      >
        <Text muted>
          {t('Chỉ đổi trạng thái phòng trống. Phòng đang có khách phải xử lý qua nhận hoặc trả phòng.')}
        </Text>
        <ChoiceField
          label={t('Trạng thái mới')}
          name="statusId"
          required
          value={statusId}
          disabled={busy}
          onValueChange={setStatusId}
          options={[
            { value: '', label: t('Chọn trạng thái phòng') },
            ...statuses
              .filter((status) => status.isActive && status.code !== 'OCCUPIED' && status.id !== room.roomStatusId)
              .map((status) => ({ value: status.id, label: roomStatusLabel(status.code, status.name, t) })),
          ]}
        />
        <FormField
          label={t('Lý do thay đổi')}
          name="reason"
          required
          initialValue={reason}
          onChange={setReason}
          disabled={busy}
        />
        <Text muted>
          {selected?.code === 'DIRTY'
            ? t('Hệ thống sẽ tạo công việc dọn phòng và lưu lý do thay đổi.')
            : t('Công việc dọn phòng đang mở sẽ được rút, kèm lý do thay đổi.')}
        </Text>
        {!!error && <ToastNotice tone="error">{error}</ToastNotice>}
        {leaving && (
          <DesktopOverlay
            mode="dialog"
            title={t('Bỏ thông tin chưa lưu và đóng?')}
            onClose={() => setLeaving(false)}
            footer={
              <>
                <Button intent="outline" onPress={() => setLeaving(false)}>
                  {t('Tiếp tục chỉnh sửa')}
                </Button>
                <Button intent="danger" disabled={busy} onPress={onClose}>
                  {t('Bỏ bản nháp')}
                </Button>
              </>
            }
          >
            <Text muted>{t('Thông tin đã nhập trong biểu mẫu sẽ không được lưu.')}</Text>
          </DesktopOverlay>
        )}
      </DesktopOverlay>
    </Form>
  );
}
