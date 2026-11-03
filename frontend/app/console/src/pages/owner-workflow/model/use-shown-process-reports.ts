import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { processPeriodKey, processReportQueryOptions, type ProcessPeriod } from '@repo/entities/process-map';
import type { HttpClient } from '@repo/shared/api';

/**
 * The reports on screen for the chosen span. Each span is read under its own key, and `useQueries` opens a new
 * observer with nothing to show for a new key, so choosing another span would empty the page until it answers.
 * The span last on screen therefore stays until the chosen one has answered, with data or with a failure.
 */
export function useShownProcessReports({
  client,
  sessionScope,
  accommodationId,
  processIds,
  chosen,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  processIds: readonly string[];
  chosen: ProcessPeriod;
}) {
  const [shown, setShown] = useState(chosen);
  const reading = useQueries({
    queries: processIds.map((id) => processReportQueryOptions(client, sessionScope, accommodationId, id, chosen)),
  });
  if (processPeriodKey(shown) !== processPeriodKey(chosen) && reading.every((query) => !query.isPending))
    setShown(chosen);
  // Only reads what the chosen span's observers fetch, so a span on screen is never polled twice.
  return useQueries({
    queries: processIds.map((id) => ({
      ...processReportQueryOptions(client, sessionScope, accommodationId, id, shown),
      enabled: false,
    })),
  });
}
