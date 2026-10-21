import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Task } from '@repo/entities/task';
import { changeTaskDeferralMutationOptions } from './change-task-deferral';

/** Keeps the version seen when opening the dialog; never silently overwrites a concurrent operator. */
export function useTaskDeferral(d: Parameters<typeof changeTaskDeferralMutationOptions>[0]) {
  const mutation = useMutation(changeTaskDeferralMutationOptions(d));
  const [snapshot, setSnapshot] = useState<Pick<Task, 'id' | 'updatedAt' | 'deferredUntil'> | null>(null);
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState(60);
  const lock = useRef(false);
  const open = (task: Task) => {
    if (lock.current) return;
    mutation.reset();
    setSnapshot(task);
    setReason('');
    setMinutes(60);
  };
  const close = () => {
    if (lock.current) return;
    setSnapshot(null);
    setReason('');
    mutation.reset();
  };
  const submit = async () => {
    if (!snapshot || !reason.trim() || lock.current) return;
    lock.current = true;
    try {
      await mutation.mutateAsync({
        id: snapshot.id,
        expectedUpdatedAt: snapshot.updatedAt,
        until: snapshot.deferredUntil ? null : new Date(Date.now() + minutes * 60000).toISOString(),
        reason,
      });
      setSnapshot(null);
      setReason('');
    } catch {
      // Keep the user's reason visible. The caller renders the error; cache is refreshed on conflict.
    } finally {
      lock.current = false;
    }
  };
  return {
    snapshot,
    reason,
    setReason,
    minutes,
    setMinutes,
    open,
    close,
    submit,
    pending: mutation.isPending,
    error: mutation.error,
    dirty: snapshot !== null && (reason.trim().length > 0 || minutes !== 60),
  };
}
