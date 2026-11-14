import { ResourceGrid } from '@di/ui/resource-grid.web';
import { FilterDialog } from '@di/ui/option-dialog.web';
import { SearchFilterBar, SelectField, YStack } from '@di/ui';
import { roomStatusLabel, translateUi, useUiLanguage } from '@/shared/lib';
import { useState, type ReactNode } from 'react';
import type { Room } from '@repo/entities/property';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import { useRoomPicker } from '../model/use-room-picker';

interface Props {
  dependencies: RegisterReservationDependencies;
  rooms: Room[];
  selectedId: string;
  selection?: { mode?: 'single' | 'multiple'; ids: string[]; limit: number; availableIds: string[] };
  disabled: boolean;
  canReadFloor: boolean;
  canReadType: boolean;
  canReadStatus: boolean;
  onSelect: (id: string) => void;
  renderFeedback: (state: { pending: boolean; error: unknown; loaded: boolean; onRetry: () => void }) => ReactNode;
}

/** The compact room choice of an arrival: search by room or type, floor and type filters, one tile per room. */
export function RoomPicker({
  dependencies: d,
  rooms,
  selectedId,
  selection,
  disabled,
  canReadFloor,
  canReadType,
  canReadStatus,
  onSelect,
  renderFeedback,
}: Props) {
  useUiLanguage();
  const [search, setSearch] = useState('');
  const [typeId, setTypeId] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftFilter, setDraftFilter] = useState({ floorId: '', typeId: '' });
  const [floorId, setFloorId] = useState('');
  const { floors, types, statuses, feedback } = useRoomPicker(d, rooms, {
    canReadFloor,
    canReadType,
    canReadStatus,
  });
  const items = rooms.filter(
    (room) =>
      (!floorId || room.floorId === floorId) &&
      (!typeId || room.roomTypeId === typeId) &&
      `${room.code} ${room.name ?? ''} ${types.get(room.roomTypeId)?.name ?? ''}`
        .toLocaleLowerCase('vi-VN')
        .includes(search.trim().toLocaleLowerCase('vi-VN')),
  );
  return (
    <YStack gap={12} minWidth={0} minHeight={0}>
      <SearchFilterBar
        value={search}
        onChange={setSearch}
        searchLabel={translateUi('Tìm phòng, hạng phòng')}
        clearLabel={translateUi('Xóa tìm kiếm')}
        filterActionLabel={translateUi('Lọc phòng')}
        filterCount={Number(!!floorId) + Number(!!typeId)}
        onFilter={
          canReadFloor || canReadType
            ? () => {
                setDraftFilter({ floorId, typeId });
                setFilterOpen(true);
              }
            : undefined
        }
      />
      {renderFeedback(feedback)}
      <ResourceGrid
        viewportHeight="260px"
        label={translateUi('Chọn phòng')}
        cardSize="xsmall"
        cardFields={['subtitle', 'status']}
        groups={
          canReadFloor
            ? floors.map((floor) => ({
                id: floor.id,
                label: floor.name,
                itemIds: items.filter((room) => room.floorId === floor.id).map((room) => room.id),
              }))
            : undefined
        }
        items={items.map((room) => {
          const status = statuses.get(room.roomStatusId);
          const selected = selection ? selection.ids.includes(room.id) : selectedId === room.id;
          return {
            id: room.id,
            title: room.code,
            label: translateUi('Chọn phòng {0}', room.code),
            subtitle: types.get(room.roomTypeId)?.name,
            status: status
              ? {
                  label: roomStatusLabel(status.code, status.name, translateUi),
                  tone:
                    status.code === 'READY'
                      ? ('success' as const)
                      : status.code === 'DIRTY'
                        ? ('warning' as const)
                        : ('neutral' as const),
                }
              : undefined,
            selected,
            disabled:
              disabled ||
              !room.isActive ||
              (selection
                ? !selection.availableIds.includes(room.id) ||
                  (selection.mode !== 'single' && !selected && selection.ids.length >= selection.limit)
                : status?.code !== 'READY'),
            onPress: () => onSelect(room.id),
          };
        })}
      />
      {filterOpen && (
        <FilterDialog
          title={translateUi('Lọc phòng')}
          closeLabel={translateUi('Đóng')}
          resetLabel={translateUi('Đặt lại')}
          applyLabel={translateUi('Áp dụng')}
          onClose={() => setFilterOpen(false)}
          onReset={() => setDraftFilter({ floorId: '', typeId: '' })}
          onApply={() => {
            setFloorId(draftFilter.floorId);
            setTypeId(draftFilter.typeId);
            setFilterOpen(false);
          }}
        >
          {canReadFloor && (
            <SelectField
              accessibilityLabel={translateUi('Tầng')}
              value={draftFilter.floorId}
              onValueChange={(floorId) => setDraftFilter((old) => ({ ...old, floorId }))}
              options={[
                { value: '', label: translateUi('Tất cả tầng') },
                ...floors.map((floor) => ({ value: floor.id, label: floor.name })),
              ]}
            />
          )}
          {canReadType && (
            <SelectField
              accessibilityLabel={translateUi('Hạng phòng')}
              value={draftFilter.typeId}
              onValueChange={(typeId) => setDraftFilter((old) => ({ ...old, typeId }))}
              options={[
                { value: '', label: translateUi('Tất cả hạng phòng') },
                ...[...types.values()].map((type) => ({ value: type.id, label: type.name })),
              ]}
            />
          )}
        </FilterDialog>
      )}
    </YStack>
  );
}
