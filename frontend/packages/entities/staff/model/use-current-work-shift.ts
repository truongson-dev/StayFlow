import { useEffect, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { myWorkShiftQueryOptions } from '../api/staff-query';
import { workShiftRemainingMs } from './staff.schema';

/** Live self-duty read; timers/polling run only while the application is visible. */
export function useCurrentWorkShift(d: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  now: () => number;
  enabled: boolean;
  foreground: boolean;
  readTimeoutMs?: number;
  retryIntervalMs?: number;
}) {
  const query = useQuery({
    ...myWorkShiftQueryOptions(d.client, d.sessionScope, d.accommodationId, d.now, d.readTimeoutMs),
    enabled: d.enabled && d.foreground,
    refetchInterval: (query) =>
      d.enabled && d.foreground ? (query.state.status === 'error' ? (d.retryIntervalMs ?? 30000) : 30000) : false,
    refetchIntervalInBackground: false,
  });
  const getRemainingMs = useCallback(() => workShiftRemainingMs(query.data, d.now()), [query.data, d.now]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!d.enabled || !d.foreground || !query.data?.shift) return;
    const timer = setInterval(() => tick((value) => value + 1), 30000);
    // Disable operations at the exact deadline rather than waiting for the next poll.
    const expiry = setTimeout(() => {
      tick((value) => value + 1);
      void query.refetch();
    }, getRemainingMs());
    return () => {
      clearInterval(timer);
      clearTimeout(expiry);
    };
  }, [d.enabled, d.foreground, query.data, getRemainingMs]);
  const onDuty = getRemainingMs() > 0;
  return { ...query, shift: onDuty ? (query.data?.shift ?? null) : null, onDuty, getRemainingMs };
}

export type CurrentWorkShiftView = ReturnType<typeof useCurrentWorkShift>;
