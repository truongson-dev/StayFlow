import type { useCurrentWorkShift } from '@repo/entities/staff';
import { stopWorkShiftMutationOptions } from '@repo/features/stop-work-shift';
import { WorkShiftPanel } from '@/widgets/work-shift';
import type { ConsoleRuntime } from '../providers/runtime';

/** The header duty control of a Staff who clocks in; App wires the stop-shift mutation into the shared cache. */
export function StaffWorkShiftPanel({
  runtime,
  sessionScope,
  accommodationId,
  duty,
  timeZone,
}: {
  runtime: ConsoleRuntime;
  sessionScope: string;
  accommodationId: string;
  duty: ReturnType<typeof useCurrentWorkShift>;
  timeZone: string;
}) {
  return (
    <WorkShiftPanel
      duty={duty}
      dependencies={{
        client: runtime.client,
        queryClient: runtime.queryClient,
        sessionScope,
        accommodationId,
        getSessionScope: runtime.getScope,
        now: runtime.sessionStore.now,
      }}
      stop={async () =>
        runtime.queryClient
          .getMutationCache()
          .build(
            runtime.queryClient,
            stopWorkShiftMutationOptions({
              client: runtime.client,
              queryClient: runtime.queryClient,
              sessionScope,
              accommodationId,
              getSessionScope: runtime.getScope,
              onShiftEnded: () => undefined,
            }),
          )
          .execute(undefined)
      }
      timeZone={timeZone}
    />
  );
}
