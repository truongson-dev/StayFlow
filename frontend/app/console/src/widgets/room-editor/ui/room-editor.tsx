import { useState, type ReactNode } from 'react';
import { ToastNotice, Button, Form, FormField, Plus, Text, YStack, useForm } from '@di/ui';
import { ChoiceField, DesktopOverlay } from '@di/ui/desktop.web';
import type { Room, Floor, RoomType, RoomStatus } from '@repo/entities/property';
import {
  normalizeRoomInput,
  roomFieldErrors,
  roomFieldOrder,
  roomServerField,
  type RoomInput,
} from '@repo/features/configure-room';
import { useConsoleText } from '@/shared/i18n';
import { translateFieldErrors } from '@repo/shared/lib';
import { requestError, serverFieldError } from '@/shared/lib';

/** What an editor of a new floor or room type, composed by the page, reports back to the room form. */
export interface ItemCreation<Item> {
  /** The saved item: the room form selects it. */
  onCreated: (item: Item) => void;
  /** Cancelled: the room form stays as it was. */
  onClose: () => void;
}

export function RoomEditor({
  room,
  floors,
  types,
  statuses,
  busy,
  failure,
  renderFloorEditor,
  renderRoomTypeEditor,
  onSave,
  onClose,
}: {
  room: Room | null;
  floors: Floor[];
  types: RoomType[];
  statuses: RoomStatus[];
  busy: boolean;
  /** The last refused save; a failure naming a field shows on it, any other as a toast. */
  failure?: unknown;
  /**
   * The editor of a new floor, opened over this form from "Tạo tầng mới". The page composes it, since widgets do not
   * import each other. Absent when the actor may not create floors: the link is then not shown.
   */
  renderFloorEditor?: (creation: ItemCreation<Floor>) => ReactNode;
  /** The editor of a new room type, from "Tạo hạng phòng mới"; absent when the actor may not create room types. */
  renderRoomTypeEditor?: (creation: ItemCreation<RoomType>) => ReactNode;
  onSave: (input: RoomInput) => void;
  onClose: () => void;
}) {
  const { t, message } = useConsoleText();
  const [initial] = useState<RoomInput>({
    code: room?.code ?? '',
    name: room?.name ?? '',
    floorId: room?.floorId ?? '',
    roomTypeId: room?.roomTypeId ?? '',
    roomStatusId: room?.roomStatusId ?? statuses.find((status) => status.code === 'READY' && status.isActive)?.id ?? '',
  });
  const [input, setInput] = useState<RoomInput>(initial);
  const [leaving, setLeaving] = useState(false);
  const [creating, setCreating] = useState<'floorId' | 'roomTypeId'>();
  const dirty = (Object.keys(initial) as (keyof RoomInput)[]).some((key) => input[key] !== initial[key]);
  const close = () => {
    if (busy) return;
    if (dirty) setLeaving(true);
    else onClose();
  };
  const serverField = roomServerField(failure);
  const form = useForm({
    errors: translateFieldErrors(roomFieldErrors(input), message),
    order: roomFieldOrder,
    values: input,
    server: serverFieldError(failure, serverField, message),
    busy,
  });
  /** The saved floor or room type fills its select; everything else typed stays. */
  const created = (key: 'floorId' | 'roomTypeId') => ({
    onCreated: (item: { id: string }) => {
      setInput((current) => ({ ...current, [key]: item.id }));
      setCreating(undefined);
    },
    onClose: () => setCreating(undefined),
  });
  const labels = {
    code: t('Số phòng'),
    name: t('Tên phòng'),
    floorId: t('Tầng'),
    roomTypeId: t('Hạng phòng'),
    roomStatusId: t('Trạng thái phòng'),
  };
  return (
    <>
      <Form form={form} onSubmit={() => onSave(normalizeRoomInput(input))}>
        <DesktopOverlay
          showClose
          title={room ? t('Chỉnh sửa phòng {0}', room.code) : t('Thêm phòng')}
          onClose={close}
          footer={
            <>
              <Button intent="outline" disabled={busy} onPress={close}>
                {t('Hủy')}
              </Button>
              <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
                {t('Lưu phòng')}
              </Form.Submit>
            </>
          }
        >
          <FormField
            disabled={busy}
            appearance="comfortable"
            label={labels.code}
            name="code"
            required
            initialValue={input.code}
            onChange={(code) => setInput({ ...input, code })}
          />
          <FormField
            disabled={busy}
            appearance="comfortable"
            label={labels.name}
            name="name"
            initialValue={input.name ?? ''}
            onChange={(name) => setInput({ ...input, name })}
          />
          {(
            [
              { key: 'floorId', prompt: 'Chọn tầng', values: floors, create: renderFloorEditor && 'Tạo tầng mới' },
              {
                key: 'roomTypeId',
                prompt: 'Chọn hạng phòng',
                values: types,
                create: renderRoomTypeEditor && 'Tạo hạng phòng mới',
              },
              { key: 'roomStatusId', prompt: 'Chọn trạng thái phòng', values: statuses, create: undefined },
            ] as const
          ).map(({ key, prompt, values, create }) => (
            <YStack key={key} gap={8}>
              {/* R6-web-14: every required field is marked by the shared field label, like "Số phòng" above. */}
              <ChoiceField
                label={labels[key]}
                name={key}
                required
                value={input[key]}
                disabled={busy || (key === 'roomStatusId' && !!room)}
                onValueChange={(value) => setInput({ ...input, [key]: value })}
                options={[
                  { value: '', label: t(prompt) },
                  ...values
                    .filter((value) => value.isActive || value.id === input[key])
                    .map((value) => ({
                      value: value.id,
                      label: value.isActive ? value.name : t('{0} (Ngừng sử dụng)', value.name),
                    })),
                ]}
              />
              {create && (
                <Button intent="link" alignSelf="flex-start" disabled={busy} onPress={() => setCreating(key)}>
                  <Plus size={16} color="$actionTextThemed" />
                  {t(create)}
                </Button>
              )}
            </YStack>
          ))}
          {room && <Text muted>{t('Dùng thao tác Đổi trạng thái vận hành để thay đổi tình trạng phòng.')}</Text>}
          {!!failure && !serverField && (
            <ToastNotice tone="error" eventKey={failure}>
              {message(requestError(failure))}
            </ToastNotice>
          )}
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
      {creating === 'floorId' && renderFloorEditor?.(created('floorId'))}
      {creating === 'roomTypeId' && renderRoomTypeEditor?.(created('roomTypeId'))}
    </>
  );
}
