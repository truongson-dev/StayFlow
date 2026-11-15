import { useEffect, type ReactNode } from 'react';
import { DateField, Field, FieldGroup, Input, SelectField, Text, XStack, YStack } from '@di/ui';
import { ResourceGrid } from '@di/ui/resource-grid.web';
import { ratePlanLabels, type RatePlan } from '@repo/entities/booking';
import type { Room } from '@repo/entities/property';
import { formatStayTime, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import type { ArrivalStay } from '../model/use-arrival-stay';

/** How a query is shown while it loads or fails: the page's own feedback, as the room picker takes it. */
export interface ArrivalFeedback {
  pending: boolean;
  error: unknown;
  loaded: boolean;
  onRetry: () => void;
}
/** What the page's room picker needs; widgets are composed by the page, so it draws the picker itself. */
export interface ArrivalRoomPicker {
  rooms: Room[];
  selectedId: string;
  selection: { mode: 'single'; ids: string[]; limit: 1; availableIds: string[] };
  disabled: boolean;
  canReadFloor: boolean;
  canReadType: boolean;
  canReadStatus: boolean;
  onSelect: (roomId: string) => void;
}

interface Props {
  stay: ArrivalStay;
  renderFeedback: (state: ArrivalFeedback) => ReactNode;
  renderRoomPicker: (picker: ArrivalRoomPicker) => ReactNode;
  /** The rooms offered: the available ones, or those of the type the desk narrowed to. */
  rooms: ArrivalStay['ready'];
  roomId: string;
  disabled: boolean;
  canReadRooms: boolean;
  canReadFloors: boolean;
  canReadStatuses: boolean;
  canReadRoomTypes: boolean;
  onPlan: (plan: RatePlan) => void;
  onRoom: (roomId: string) => void;
  /** Shown above the room list once the departure is valid, e.g. a room type filter. */
  filter?: ReactNode;
}

/** The terms and the room of a walk-in stay: rate plan (only where the hotel sells one), departure, ready room. */
export function ArrivalStayFields({
  stay,
  renderFeedback,
  renderRoomPicker,
  rooms,
  roomId,
  disabled,
  canReadRooms,
  canReadFloors,
  canReadStatuses,
  canReadRoomTypes,
  onPlan,
  onRoom,
  filter,
}: Props) {
  useUiLanguage();
  const { availability, roomCatalog, types, validRange } = stay;
  useEffect(() => {
    if (
      !disabled &&
      roomId &&
      (!validRange || availability.isError || (availability.isSuccess && !rooms.some((room) => room.roomId === roomId)))
    )
      onRoom('');
  }, [disabled, roomId, validRange, availability.isSuccess, availability.isError, rooms, onRoom]);
  return (
    <>
      <Field label={translateUi('Giờ nhận phòng')}>
        {({ id }) => <Input id={id} value={formatStayTime(stay.now, stay.timeZone)} readOnly />}
      </Field>
      {stay.priced && (
        <Field label={translateUi('Gói giá')}>
          {({ id }) => (
            <SelectField
              id={id}
              accessibilityLabel={translateUi('Gói giá')}
              value={stay.plan}
              disabled={disabled}
              options={stay.ratePlans.map((value) => ({ value, label: translateMessage(ratePlanLabels[value]) }))}
              onValueChange={onPlan}
            />
          )}
        </Field>
      )}
      <FieldGroup name="checkOut" label={translateUi('Ngày và giờ trả phòng')}>
        <XStack gap={12} flexWrap="wrap" alignItems="flex-start">
          <YStack flex={1} minWidth={180}>
            <DateField
              label={translateUi('Ngày trả phòng')}
              value={stay.date}
              min={stay.today}
              disabled={disabled}
              onValueChange={stay.setDate}
            />
          </YStack>
          <YStack flex={1} minWidth={180}>
            <Field label={translateUi('Giờ trả phòng')} id="walk-in-check-out-time">
              {({ id }) => (
                <Input id={id} type="time" value={stay.time} disabled={disabled} onChangeText={stay.setTime} />
              )}
            </Field>
          </YStack>
        </XStack>
      </FieldGroup>
      {renderFeedback({
        pending: validRange && availability.isPending,
        error: availability.error,
        loaded: !!availability.data,
        onRetry: () => void availability.refetch(),
      })}
      {canReadRooms &&
        renderFeedback({
          pending: roomCatalog.isPending,
          error: roomCatalog.error,
          loaded: !!roomCatalog.data,
          onRetry: () => void roomCatalog.refetch(),
        })}
      {!validRange && <Text muted>{translateUi('Chọn giờ trả phòng để xem phòng trống.')}</Text>}
      {validRange && (
        <YStack gap={12}>
          {filter}
          <FieldGroup name="roomId" label={translateUi('Phòng sẵn sàng')} flexShrink={0}>
            {canReadRooms ? (
              renderRoomPicker({
                rooms: (roomCatalog.data ?? [])
                  .filter((room) => rooms.some((item) => item.roomId === room.id))
                  .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
                selectedId: roomId,
                disabled,
                canReadFloor: canReadFloors,
                canReadType: canReadRoomTypes,
                canReadStatus: canReadStatuses,
                selection: {
                  mode: 'single',
                  ids: roomId ? [roomId] : [],
                  limit: 1,
                  availableIds: rooms.map((room) => room.roomId),
                },
                onSelect: onRoom,
              })
            ) : (
              <ResourceGrid
                label={translateUi('Phòng sẵn sàng')}
                cardSize="xsmall"
                cardFields={['subtitle', 'status']}
                items={rooms.map((room) => ({
                  id: room.roomId,
                  label: translateUi('Phòng {0}', room.roomCode),
                  title: room.roomCode,
                  subtitle: types.data?.find((type) => type.id === room.roomTypeId)?.name,
                  selected: roomId === room.roomId,
                  onPress: () => onRoom(room.roomId),
                }))}
              />
            )}
          </FieldGroup>
        </YStack>
      )}
    </>
  );
}
