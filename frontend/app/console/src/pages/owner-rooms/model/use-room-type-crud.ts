import { useMemo, useState } from 'react';
import type { RoomType } from '@repo/entities/property';
import type { RoomTypeSave } from '@/widgets/room-type-editor';
import { useCatalogCrud } from './use-catalog-crud';
import type { RoomTypeSubmission, RoomTypeWorkflow, RoomTypeWorkflowDependencies } from './room-type-workflow';

/**
 * The room type catalog's screen state, with the price a new room type is saved with. A room type cannot be booked
 * until it has a price, so the editor asks for both and one save does both (the workflow is composed by the App
 * layer). When the room type is created and the prices are refused, the room type stays in `created`: the editor
 * stays open and the next save only retries the prices, instead of creating a second room type or meeting its own
 * code.
 */
export function useRoomTypeCrud(workflow: RoomTypeWorkflow, dependencies: RoomTypeWorkflowDependencies) {
  const { client, sessionScope, accommodationId, getScope } = dependencies;
  const [created, setCreated] = useState<RoomType>();
  const feature = useMemo(
    () => workflow({ client, sessionScope, accommodationId, getScope }, setCreated),
    [workflow, client, sessionScope, accommodationId, getScope],
  );
  const crud = useCatalogCrud<RoomType, RoomTypeSubmission>(feature);
  return {
    ...crud,
    created,
    close() {
      if (crud.busy) return;
      setCreated(undefined);
      crud.close();
    },
    openEditor(item: RoomType | null) {
      if (crud.busy) return;
      setCreated(undefined);
      crud.openEditor(item);
    },
    /** `onSaved` receives the room type once it, and its prices when it was priced, are saved. */
    save(save: RoomTypeSave, onSaved?: (item: RoomType) => void) {
      crud.save({ ...save, created }, (item) => {
        setCreated(undefined);
        onSaved?.(item);
      });
    },
  };
}
