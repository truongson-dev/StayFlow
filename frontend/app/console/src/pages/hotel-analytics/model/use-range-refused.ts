import { skipToken, useQuery } from '@tanstack/react-query';
import {
  cashAnalyticsQueryOptions,
  demandAnalyticsQueryOptions,
  guestAnalyticsQueryOptions,
  isAnalyticsRangeError,
  type AnalyticsKind,
  type AnalyticsRange,
  type ReportReadDependencies,
} from '@repo/entities/report';

const optionsOf = {
  guests: guestAnalyticsQueryOptions,
  cash: cashAnalyticsQueryOptions,
  demand: demandAnalyticsQueryOptions,
} as const;

/**
 * Whether the backend refused the range being read in [kind]'s tab, so the picker can mark itself. The panel owns the
 * request; this only watches its result (a `skipToken` query, which never fetches here but follows the panel's cache entry).
 */
export function useRangeRefused(
  deps: ReportReadDependencies,
  kind: AnalyticsKind,
  range: AnalyticsRange,
  timeZone: string,
): boolean {
  const { queryKey } = optionsOf[kind](deps, range, timeZone);
  const query = useQuery({ queryKey, queryFn: skipToken });
  return query.isError && isAnalyticsRangeError(query.error);
}
