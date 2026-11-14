import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { SHIFT_ENDING_LEAD_MS, useShiftEndingLead } from '@repo/entities/staff';
import { isStaffTaskInProgress, type Task } from '@repo/entities/task';
import { releaseHeldTasksMutationOptions, type ReleaseTaskDependencies } from '@repo/features/release-task';
import type { ExtendWorkShiftInput } from '@repo/features/extend-work-shift';
import { apiErrorCode } from '@repo/shared/api';
import type { ShiftEndingAnswer, ShiftExtensionMinutes } from '../../widgets/shift-ending-dialog';
import type { PlatformRuntime } from '../providers/platform-runtime';

/** Asks only while the shift is within the lead, tasks are still held and this end was not dismissed. */
export function isShiftEndingDue(state: {
  shiftEnd: string | null;
  remainingMs: number;
  heldCount: number;
  dismissedEnd: string | null;
}) {
  return (
    state.shiftEnd !== null &&
    state.remainingMs <= SHIFT_ENDING_LEAD_MS &&
    state.heldCount > 0 &&
    state.dismissedEnd !== state.shiftEnd
  );
}

/**
 * Shift-end prompt state. It opens once the running shift is within the lead of its end while the staff member
 * still holds tasks. Closing it hides it until the app returns to the foreground; a new end (overtime) or a tapped
 * shift-ending push shows it again. Unanswered, the backend releases the tasks when the shift ends.
 */
export function useShiftEnding({
  runtime,
  dependencies,
  staffId,
  shiftEnd,
  shiftRemainingMs,
  refreshShift,
  tasks,
  foreground,
  extend,
}: {
  runtime: PlatformRuntime;
  dependencies: ReleaseTaskDependencies;
  staffId: string | null;
  /** Staff duty state, independent of login. */
  shiftEnd: string | null;
  shiftRemainingMs: () => number;
  refreshShift: () => Promise<unknown>;
  tasks: readonly Task[] | undefined;
  foreground: boolean;
  extend: ((input: ExtendWorkShiftInput) => Promise<unknown>) | null;
}) {
  // Timers stop with the app; the lead starts again on the next foreground.
  const due = useShiftEndingLead({ shiftEnd, shiftRemainingMs, foreground });
  const [dismissedEnd, setDismissedEnd] = useState<string | null>(null);
  useEffect(() => {
    if (foreground) setDismissedEnd(null);
  }, [foreground]);
  const held = staffId ? (tasks ?? []).filter((task) => isStaffTaskInProgress(task, staffId)) : [];
  const release = useMutation(releaseHeldTasksMutationOptions(dependencies));
  const overtime = useMutation({
    mutationFn: (minutes: ShiftExtensionMinutes) => {
      if (!extend || !shiftEnd) throw new Error('Shift operations are not ready');
      return extend({ minutes, expectedEndAt: shiftEnd });
    },
    retry: false,
    gcTime: 0,
    onError: (error) => {
      // Another answer already moved the end; read it so the prompt shows the current one.
      if (apiErrorCode(error) === 'STAFF_SHIFT_STALE') void refreshShift().catch(runtime.reportError);
    },
  });
  const pending: ShiftEndingAnswer | null = release.isPending
    ? 'release'
    : overtime.isPending
      ? (overtime.variables ?? null)
      : null;
  // `due` re-renders when the lead starts; the store gives the remaining time at that render.
  const open =
    due &&
    isShiftEndingDue({
      shiftEnd,
      remainingMs: shiftRemainingMs(),
      heldCount: held.length,
      dismissedEnd,
    });
  return {
    open,
    shiftEnd,
    heldCount: held.length,
    pending,
    error: release.error ?? overtime.error,
    release: () => {
      overtime.reset();
      release.mutate({});
    },
    extend: (minutes: ShiftExtensionMinutes) => {
      release.reset();
      overtime.mutate(minutes);
    },
    dismiss: () => {
      release.reset();
      overtime.reset();
      setDismissedEnd(shiftEnd);
    },
    /** A tapped shift-ending push asks again even after the prompt was closed. */
    reopen: () => setDismissedEnd(null),
  };
}
