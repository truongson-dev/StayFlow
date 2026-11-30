import { useQuery } from '@tanstack/react-query';
import {
  cashShiftClosersQueryOptions,
  cashShiftHistoryQueryOptions,
  currentCashShiftQueryOptions,
} from '@repo/entities/cash-shift';
import { staffCollectionQueryOptions, useShiftEndingLead } from '@repo/entities/staff';
import type { HttpClient } from '@repo/shared/api';
import { decideCashShiftPrompt, type CashShiftAsk } from '../lib/cash-shift-prompt';

export interface CashShiftPromptDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

/**
 * Reads the cash state and the person's work shift and returns the one prompt they owe, or null. Nothing is read
 * unless [enabled] (native PMS, a running work shift and a cash shift permission).
 */
export function useCashShiftPrompt({
  dependencies: d,
  enabled,
  staffId,
  canOpen,
  canClose,
  canReadStaff,
  shiftEnd,
  shiftRemainingMs,
  foreground,
}: {
  dependencies: CashShiftPromptDependencies;
  enabled: boolean;
  staffId: string;
  canOpen: boolean;
  canClose: boolean;
  canReadStaff: boolean;
  /** `expectedEndAt` of the running work shift, read live: extending the shift moves the reminder. */
  shiftEnd: string | null;
  shiftRemainingMs: () => number;
  foreground: boolean;
}) {
  const current = useQuery({ ...currentCashShiftQueryOptions(d.client, d.sessionScope, d.accommodationId), enabled });
  const mode = current.data?.mode;
  const day = current.data?.businessDate ?? '';
  const open = current.data?.shift?.status === 'OPEN';
  const endingSoon = useShiftEndingLead({ shiftEnd, shiftRemainingMs, foreground });
  // DAILY keeps one shift per date: a closed one means the day has had its shift, so nothing asks to open another.
  const today = useQuery({
    ...cashShiftHistoryQueryOptions(d.client, d.sessionScope, d.accommodationId, { from: day, to: day }),
    enabled: enabled && canOpen && mode === 'DAILY' && !open && day !== '',
  });
  const closers = useQuery({
    ...cashShiftClosersQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: enabled && canClose && mode === 'DAILY' && open && endingSoon,
  });
  const prompt: CashShiftAsk | null =
    enabled && current.data
      ? decideCashShiftPrompt({
          current: current.data,
          dailyDone: today.data ? today.data.length > 0 : undefined,
          staffId,
          canOpen,
          canClose,
          endingSoon,
          closers: closers.data,
          shiftEnd,
        })
      : null;
  const opener = prompt?.kind === 'close-first' ? prompt.shift.openedBy : null;
  const staff = useQuery({
    ...staffCollectionQueryOptions({
      client: d.client,
      sessionScope: d.sessionScope,
      accommodationId: d.accommodationId,
    }),
    enabled: canReadStaff && opener?.type === 'STAFF',
  });
  const openerName =
    opener?.type === 'STAFF' ? (staff.data?.find((member) => member.id === opener.id)?.name ?? null) : null;
  return { prompt, businessDate: current.data?.businessDate ?? null, openerName };
}
