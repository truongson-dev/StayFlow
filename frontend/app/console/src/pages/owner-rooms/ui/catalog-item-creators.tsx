import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import type { Floor, RoomType } from '@repo/entities/property';
import { createConfigureFloor } from '@repo/features/configure-floor';
import { FloorEditor } from '@/widgets/floor-editor';
import { RoomTypeEditor } from '@/widgets/room-type-editor';
import type { ItemCreation } from '@/widgets/room-editor';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { nextFloorSortOrder } from '../model/next-floor-sort-order';
import { useCatalogCrud } from '../model/use-catalog-crud';
import type { RoomTypeWorkflow } from '../model/room-type-workflow';
import { useRoomTypeCrud } from '../model/use-room-type-crud';

interface CatalogDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  getScope: () => string | null;
}

/**
 * The floor editor of the floor catalog, opened over the room form: the same editor, props and create mutation as
 * "Thêm tầng", shown as a dialog so the room form stays in view behind it. It is mounted only while open, so a closed
 * editor leaves no mutation state behind.
 */
export function FloorCreator({
  client,
  sessionScope,
  accommodationId,
  getScope,
  floors,
  onCreated,
  onClose,
}: CatalogDependencies & { floors: readonly Floor[] } & ItemCreation<Floor>) {
  const { message } = useConsoleText();
  const queryClient = useQueryClient();
  const feature = useMemo(
    () => createConfigureFloor({ client, queryClient, sessionScope, accommodationId, getScope }),
    [client, queryClient, sessionScope, accommodationId, getScope],
  );
  const crud = useCatalogCrud(feature);
  return (
    <FloorEditor
      floor={null}
      mode="dialog"
      takenCodes={floors.map((floor) => floor.code)}
      nextSortOrder={nextFloorSortOrder(floors)}
      busy={crud.busy}
      error={crud.saveError ? message(requestError(crud.saveError)) : undefined}
      onClose={onClose}
      onSave={(input) => crud.save(input, onCreated)}
    />
  );
}

/** The room type editor of the room type catalog, opened over the room form; see `FloorCreator`. */
export function RoomTypeCreator({
  client,
  sessionScope,
  accommodationId,
  getScope,
  roomTypes,
  pricing,
  workflow,
  onCreated,
  onClose,
}: CatalogDependencies & {
  roomTypes: readonly RoomType[];
  /** A new room type is saved with its prices; see `RoomTypeEditor`. */
  pricing: boolean;
  workflow: RoomTypeWorkflow;
} & ItemCreation<RoomType>) {
  const { message } = useConsoleText();
  const crud = useRoomTypeCrud(workflow, { client, sessionScope, accommodationId, getScope });
  return (
    <RoomTypeEditor
      roomType={null}
      mode="dialog"
      takenCodes={roomTypes.map((type) => type.code)}
      busy={crud.busy}
      error={crud.saveError ? message(requestError(crud.saveError)) : undefined}
      pricing={pricing}
      created={crud.created}
      onClose={onClose}
      onSave={(save) => crud.save(save, onCreated)}
    />
  );
}
