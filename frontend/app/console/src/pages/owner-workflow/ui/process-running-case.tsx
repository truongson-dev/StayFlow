import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { processCasesQueryOptions, type ProcessCaseItem } from '@repo/entities/process-map';
import type { CaseStepStandard } from '../model/process-case-detail';
import { caseChip } from '../model/process-case-rows';
import { ProcessCaseDrawer, type CaseDrawerItem } from './process-case-drawer';

/** How far back a case behind a live token is looked up. */
const LOOKUP_DAYS = 30;
/** The search goes by id prefix, so a few neighbours can come along. */
const LOOKUP_SIZE = 5;

/** The case behind a live token, read from the server; the board's own facts stand in until it answers. */
export function ProcessRunningCase({
  client,
  sessionScope,
  accommodationId,
  timeZone,
  caseId,
  processId,
  processName,
  stepName,
  standardOf,
  visit,
  onOpenStaff,
  onClose,
}: {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
  timeZone?: string;
  caseId: string;
  processId: string;
  processName: string;
  stepName: (elementId: string) => string | undefined;
  standardOf: (elementId: string) => CaseStepStandard | undefined;
  visit?: {
    late: boolean;
    paused: boolean;
    elapsedSeconds: number | null;
    enteredAt?: string;
    person: string;
  };
  onOpenStaff?: () => void;
  onClose: () => void;
}) {
  const cases = useQuery(
    processCasesQueryOptions(client, sessionScope, accommodationId, {
      processId,
      period: { days: LOOKUP_DAYS },
      search: caseId,
      size: LOOKUP_SIZE,
    }),
  );
  const found: ProcessCaseItem | undefined = cases.data?.items.find((item) => item.caseId === caseId);
  const item: CaseDrawerItem = {
    caseId,
    processId,
    processName,
    status: 'RUNNING',
    // The visit only knows the current step; the case's own start and length stay unknown until the lookup finds it.
    startedAt: null,
    endedAt: null,
    durationSeconds: null,
    currentStep: null,
    abortReason: null,
    assigneeId: null,
    assigneeName: null,
    taskId: null,
    stepCount: 0,
    steps: [],
    ...found,
  };
  return (
    <ProcessCaseDrawer
      item={{ ...item, assigneeName: item.assigneeName ?? visit?.person ?? null }}
      chip={caseChip(item, visit?.late ?? false)}
      loading={cases.isPending}
      paused={visit?.paused}
      runningSeconds={visit?.elapsedSeconds}
      timeZone={timeZone}
      stepName={stepName}
      standardOf={standardOf}
      onOpenStaff={onOpenStaff}
      onClose={onClose}
    />
  );
}
