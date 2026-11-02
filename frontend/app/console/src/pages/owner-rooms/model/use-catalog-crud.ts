import { useEffect, useState } from 'react';
import { useMutation, type UseMutationOptions } from '@tanstack/react-query';

/** The part every catalog feature (room type, floor) shares: create, update and confirmed deactivation. */
export interface CatalogFeature<Item, Input> {
  reset: () => void;
  mutations: {
    create: UseMutationOptions<Item, Error, Input>;
    update: UseMutationOptions<Item, Error, { id: string; input: Input }>;
    delete: UseMutationOptions<Item, Error, string>;
  };
}

/**
 * Screen state of one catalog section: which item is being edited or deactivated, the typed
 * confirmation and the mutations. `editing` is `null` for a new item and `undefined`
 * when the editor is closed.
 */
export function useCatalogCrud<Item extends { id: string }, Input>(feature: CatalogFeature<Item, Input>) {
  useEffect(() => () => feature.reset(), [feature]);
  const create = useMutation(feature.mutations.create);
  const update = useMutation(feature.mutations.update);
  const remove = useMutation(feature.mutations.delete);
  const [editing, setEditing] = useState<Item | null | undefined>();
  const [deleting, setDeleting] = useState<Item>();
  const busy = create.isPending || update.isPending || remove.isPending;
  function reset() {
    feature.reset();
    create.reset();
    update.reset();
    remove.reset();
  }
  function close() {
    if (busy) return;
    reset();
    setEditing(undefined);
    setDeleting(undefined);
  }
  return {
    busy,
    editing,
    deleting,
    close,
    saveError: create.error ?? update.error,
    deleteError: remove.error,
    openEditor(item: Item | null) {
      if (busy) return;
      reset();
      setEditing(item);
    },
    openDelete(item: Item) {
      if (busy) return;
      reset();
      setDeleting(item);
    },
    /** `onSaved` receives the item the backend saved, once the lists that show it are refreshed. */
    save(input: Input, onSaved?: (item: Item) => void) {
      const callbacks = {
        onSuccess: (item: Item) => {
          setEditing(undefined);
          reset();
          onSaved?.(item);
        },
      };
      if (editing) update.mutate({ id: editing.id, input }, callbacks);
      else create.mutate(input, callbacks);
    },
    confirmDelete() {
      if (!deleting) return;
      remove.mutate(deleting.id, {
        onSuccess: () => {
          setDeleting(undefined);
          reset();
        },
      });
    },
  };
}
