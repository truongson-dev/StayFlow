import { useEffect, useRef, useState } from 'react';
import type { CheckinHandoff } from '@repo/entities/checkin-group';
import type { PlatformRuntime } from '../providers/platform-runtime';

/**
 * Declarations handed over to this desk, queued while `enabled`. A handoff of the group already being received
 * (`activeGroupCode`) and a repeat of a queued one are dropped.
 */
export function useCheckinHandoffs({
  runtime,
  sessionScope,
  accommodationId,
  staffId,
  enabled,
  activeGroupCode,
}: {
  runtime: PlatformRuntime;
  sessionScope: string;
  accommodationId: string;
  staffId: string;
  enabled: boolean;
  activeGroupCode: string | null;
}) {
  const [handoffs, setHandoffs] = useState<CheckinHandoff[]>([]);
  const activeCode = useRef(activeGroupCode);
  activeCode.current = activeGroupCode;
  useEffect(() => {
    if (!enabled) return;
    const stream = runtime.checkinHandoffs(accommodationId, staffId, (handoff) => {
      if (handoff.code === activeCode.current) return;
      setHandoffs((previous) =>
        previous.some((item) => item.id === handoff.id || item.groupId === handoff.groupId)
          ? previous
          : [...previous, handoff],
      );
    });
    stream.start();
    return stream.dispose;
  }, [runtime, accommodationId, sessionScope, staffId, enabled]);
  return [handoffs, setHandoffs] as const;
}
