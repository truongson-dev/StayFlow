import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createAdoptGuestSession } from '../../packages/features/adopt-guest-session/index';
import { generateReservationQrMutationOptions } from '../../packages/features/generate-reservation-qr/index';
import {
  startServiceRequestCaseMutationOptions,
  type ServiceRequestCase,
} from '../../packages/features/start-service-request-case/index';
import { createTaskMutationOptions } from '../../packages/features/create-task/index';
import { claimTaskMutationOptions } from '../../packages/features/claim-task/index';
import { cancelTaskMutationOptions } from '../../packages/features/cancel-task/index';
import { completeTaskMutationOptions } from '../../packages/features/complete-task/index';
import { seeTaskCompletionMutationOptions } from '../../packages/features/see-task-completion/index';
import { uploadTaskAttachmentMutationOptions } from '../../packages/features/upload-task-attachment/index';
import { createBrowserMultipartPort, browserFileInput } from '../../app/extension/src/shared/platform/files/index';
import {
  accommodationId,
  inHouseStay,
  mutate,
  readDatabaseJson,
  required,
  runtime,
  type LiveRuntime,
} from './live-fixtures';

const housekeeperId = 'dev-housekeeper-a';
const outboxRowSchema = z.object({
  event_id: z.uuid(),
  client_source: z.string(),
  accommodation_id: z.string(),
  schema_version: z.string(),
  process_id: z.string(),
  process_version: z.number().int(),
  case_id: z.string(),
  sequence: z.number().int(),
  element_id: z.string(),
  element_instance_id: z.uuid(),
  lifecycle: z.enum([
    'SCHEDULE',
    'ASSIGN',
    'REASSIGN',
    'START',
    'SUSPEND',
    'RESUME',
    'COMPLETE',
    'WITHDRAW',
    'ATE_ABORT',
    'PI_ABORT',
    'OBSERVE',
  ]),
  incoming_flow_ids: z.array(z.string()),
  occurred_at: z.string(),
  actor_id: z.string().nullable(),
  attributes: z.record(z.string(), z.unknown()),
  attempt_count: z.number().int(),
  next_attempt_at: z.string(),
  sent_at: z.string().nullable(),
  failed_at: z.string().nullable(),
  created_at: z.string(),
});
type OutboxRow = z.infer<typeof outboxRowSchema>;
const deliverySchema = z.array(
  z.object({
    status: z.number().int(),
    authorization: z.string().nullable(),
    contentType: z.string().nullable(),
    body: z.string(),
  }),
);

const timezone = 'Asia/Ho_Chi_Minh';

/** Expected BPMN step: element, lifecycle, incoming flows and who acts (null = system). */
type Step = [element: string, lifecycle: OutboxRow['lifecycle'], flows: string[], actor: 'guest' | 'staff' | null];
// The case opens when the form is shown: Process_GuestServiceRequest version 2 puts the token on the beginning.
const started: Step[] = [
  ['StartEvent_ServiceNeeded', 'COMPLETE', [], 'guest'],
  ['Gateway_RequestEntry', 'COMPLETE', ['Flow_1'], 'guest'],
  ['Task_BeginRequest', 'SCHEDULE', ['Flow_RequestEntry_To_Begin'], 'guest'],
  ['Task_BeginRequest', 'START', [], 'guest'],
];
// No screen reported its moments here, so sending the request also gives the typing its step, started and completed.
const submitted: Step[] = [
  ['Task_BeginRequest', 'COMPLETE', [], 'guest'],
  ['Gateway_InputMethod', 'COMPLETE', ['Flow_2'], 'guest'],
  ['Task_TypeTextRequest', 'SCHEDULE', ['Flow_4'], 'guest'],
  ['Task_TypeTextRequest', 'START', [], 'guest'],
  ['Task_TypeTextRequest', 'COMPLETE', [], 'guest'],
  ['Gateway_MergeRequestInput', 'COMPLETE', ['Flow_6'], null],
  ['Task_LocateRoomAndFilterStaff', 'START', ['Flow_7'], null],
  ['Task_LocateRoomAndFilterStaff', 'COMPLETE', [], null],
  ['Task_BroadcastRequest', 'START', ['Flow_8'], null],
  ['Task_BroadcastRequest', 'COMPLETE', [], null],
  ['Gateway_AwaitFirstClaim', 'COMPLETE', ['Flow_9'], null],
];
const claimed: Step[] = [
  ['Event_TaskClaimed', 'COMPLETE', ['Flow_10'], 'staff'],
  ['Task_PerformService', 'SCHEDULE', ['Flow_12'], 'staff'],
  ['Task_PerformService', 'START', [], 'staff'],
];
// The staff completing the service schedules the notice; the guest seeing the request completed receives it and ends the case.
const completed: Step[] = [
  ['Task_PerformService', 'COMPLETE', [], 'staff'],
  ['Task_NotifyGuestCompletion', 'SCHEDULE', ['Flow_23'], null],
];
const noticed: Step[] = [
  ['Task_NotifyGuestCompletion', 'START', [], 'guest'],
  ['Task_NotifyGuestCompletion', 'COMPLETE', [], 'guest'],
  ['EndEvent_RequestCompleted', 'COMPLETE', ['Flow_24'], null],
];
const cancelledWaitingFirstClaim: Step[] = [['Gateway_AwaitFirstClaim', 'PI_ABORT', [], 'guest']];

function caseRows(caseId: string): OutboxRow[] {
  return z
    .array(outboxRowSchema)
    .parse(
      readDatabaseJson(
        "SELECT coalesce(json_agg(o ORDER BY o.sequence), '[]') FROM diflow_outbox o WHERE o.case_id = :'case';",
        { case: caseId },
      ),
    );
}
function outboxTotals() {
  return z
    .object({ cases: z.number(), events: z.number() })
    .parse(
      readDatabaseJson(
        "SELECT json_build_object('cases', count(DISTINCT case_id), 'events', count(*)) FROM diflow_outbox;",
      ),
    );
}
function requestsForCase(caseId: string) {
  return z.number().parse(readDatabaseJson("SELECT count(*) FROM requests WHERE case_id = :'case';", { case: caseId }));
}
/** Sequences whose element is missing from the stored BPMN definition, or whose incoming flow does not target that element. */
function offBpmnSequences(caseId: string) {
  return z.array(z.number()).parse(
    readDatabaseJson(
      `
    SELECT coalesce(json_agg(o.sequence ORDER BY o.sequence), '[]') FROM diflow_outbox o
    JOIN bpmn_processes p ON p.id = o.process_id AND p.version = o.process_version
    WHERE o.case_id = :'case' AND (NOT xpath_exists(format('//*[@id="%s"]', o.element_id), p.bpmn_file)
      OR EXISTS (SELECT 1 FROM unnest(o.incoming_flow_ids) flow WHERE NOT xpath_exists(
        format('//*[local-name()="sequenceFlow" and @id="%s" and @targetRef="%s"]', flow, o.element_id), p.bpmn_file)));`,
      { case: caseId },
    ),
  );
}
async function deliveries() {
  return deliverySchema.parse(
    await (await fetch(`${required('FE_HEADLESS_DIFLOW_URL')}/verification/deliveries`)).json(),
  );
}
async function answerDiflowWith(status: number) {
  expect(
    (await fetch(`${required('FE_HEADLESS_DIFLOW_URL')}/verification/status`, { method: 'PUT', body: String(status) }))
      .status,
  ).toBe(204);
}
async function eventually<T>(
  read: () => T | Promise<T>,
  accept: (value: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (accept(value) || Date.now() > deadline) return value;
    await new Promise((done) => setTimeout(done, 200));
  }
}

/** Every recorded fact of the case, in order, matches the BPMN path the business transitions took. */
function expectCase(
  rows: OutboxRow[],
  link: ServiceRequestCase,
  guestId: string,
  taskId: string | null,
  steps: Step[],
) {
  expect(rows.map((row) => [row.element_id, row.lifecycle, row.incoming_flow_ids, row.actor_id])).toEqual(
    steps.map(([element, lifecycle, flows, actor]) => [
      element,
      lifecycle,
      flows,
      actor === 'guest' ? guestId : actor === 'staff' ? housekeeperId : null,
    ]),
  );
  expect(rows.map((row) => row.sequence)).toEqual(rows.map((_, index) => index + 1));
  for (const row of rows) {
    expect(row).toMatchObject({
      client_source: 'stayflow',
      schema_version: '0.1',
      accommodation_id: accommodationId,
      process_id: 'Process_GuestServiceRequest',
      process_version: rows[0]?.process_version,
      case_id: link.caseId,
    });
  }
  expect(new Set(rows.map((row) => row.event_id)).size).toBe(rows.length);
  // One instance per element on these loop-free paths: START, COMPLETE and PI_ABORT of an element share it.
  const instances = new Map<string, Set<string>>();
  for (const row of rows)
    instances.set(row.element_id, (instances.get(row.element_id) ?? new Set()).add(row.element_instance_id));
  expect([...instances.values()].every((ids) => ids.size === 1)).toBe(true);
  expect(new Set([...instances.values()].flatMap((ids) => [...ids])).size).toBe(instances.size);
  const occurred = rows.map((row) => Date.parse(row.occurred_at));
  expect(occurred).toEqual([...occurred].sort((left, right) => left - right));
  expect(rows.slice(0, started.length).map((row) => row.attributes)).toEqual(started.map(() => ({ timezone })));
  if (taskId) {
    for (const row of rows.slice(started.length))
      expect(row.attributes).toEqual({
        task_id: taskId,
        timezone,
        ...(row.sequence <= started.length + submitted.length ? { category: 'house-keeping' } : {}),
        ...(row.lifecycle === 'START' ? { processing_threshold_ms: expect.any(Number) } : {}),
        ...(row.element_id === 'Task_PerformService' ? { assignee_id: expect.any(String) } : {}),
        // Service time starts when staff claim, but the wait before it is measured from when the task became ready.
        ...(row.element_id === 'Task_PerformService' && row.lifecycle === 'START'
          ? { ready_at: expect.any(String) }
          : {}),
      });
  }
  expect(offBpmnSequences(link.caseId)).toEqual([]);
}

/** The case is delivered once per event to DiFlow, with the credential and the payload of its outbox row. */
async function expectDelivered(caseId: string, count: number) {
  const rows = await eventually(
    () => caseRows(caseId),
    (current) => current.length === count && current.every((row) => row.sent_at !== null),
  );
  expect(rows).toHaveLength(count);
  expect(rows.every((row) => row.sent_at !== null && row.failed_at === null && row.attempt_count === 1)).toBe(true);
  const received = await deliveries();
  for (const row of rows) {
    const attempts = received.filter((delivery) => JSON.parse(delivery.body).event_id === row.event_id);
    expect(attempts.map((attempt) => attempt.status)).toEqual([201]);
    for (const attempt of attempts) {
      expect(attempt.authorization).toBe(`Bearer ${required('FE_HEADLESS_DIFLOW_TOKEN')}`);
      expect(attempt.contentType).toMatch(/^application\/json/);
      const payload = z.object({ occurred_at: z.string() }).loose().parse(JSON.parse(attempt.body));
      expect(Date.parse(payload.occurred_at)).toBe(Date.parse(row.occurred_at));
      expect({ ...payload, occurred_at: row.occurred_at }).toEqual({
        schema_version: row.schema_version,
        source: row.client_source,
        accommodation_id: row.accommodation_id,
        process_id: row.process_id,
        process_version: row.process_version,
        case_id: row.case_id,
        event_id: row.event_id,
        sequence: row.sequence,
        element_id: row.element_id,
        element_instance_id: row.element_instance_id,
        lifecycle: row.lifecycle,
        incoming_flow_ids: row.incoming_flow_ids,
        occurred_at: row.occurred_at,
        actor_id: row.actor_id,
        attributes: row.attributes,
      });
    }
  }
  return rows;
}

async function adoptGuest(manager: LiveRuntime, guest: LiveRuntime, roomCode: string) {
  const stay = await inHouseStay(manager, roomCode, 'Trần Quốc Bảo');
  const credential = await mutate(
    manager.queryClient,
    generateReservationQrMutationOptions({ ...manager.dependencies(), reservationId: stay.reservationId }),
    undefined,
  );
  await createAdoptGuestSession(guest).adopt({
    accessToken: credential.accessToken,
    expiresAt: credential.expiresAt,
    accommodationId,
    reservationId: stay.reservationId,
  });
}
function evidence() {
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0a8AAAAASUVORK5CYII=',
    'base64',
  );
  return browserFileInput(new File([bytes], 'evidence.png', { type: 'image/png' }));
}

// Run serially after the headless suite: the local DiFlow sink answer is shared by every dispatch of the backend.
describe
  .skipIf(!process.env.FE_HEADLESS_DIFLOW_URL)
  .sequential('disposable backend: guest service request outbox and DiFlow delivery', () => {
    it('records each business transition as its BPMN path, atomically, and delivers every event once', async () => {
      const guest = runtime();
      const manager = runtime();
      const staff = runtime();
      try {
        await manager.login('manager');
        await staff.login('housekeeper');
        await adoptGuest(manager, guest, 'OUTBOX-COMPLETE');
        await answerDiflowWith(201);
        const guestFeature = guest.dependencies();

        // Rejected commands leave no trace in the outbox.
        const before = outboxTotals();
        await expect(
          mutate(staff.queryClient, startServiceRequestCaseMutationOptions(staff.dependencies()), undefined),
        ).rejects.toMatchObject({ error: { kind: 'http', status: 403 } });
        await expect(
          mutate(guest.queryClient, createTaskMutationOptions(guestFeature), {
            category: 'house-keeping',
            content: 'No case',
          }),
        ).rejects.toMatchObject({ error: { kind: 'http', status: 400 } });
        expect(outboxTotals()).toEqual(before);

        // Completed request: case opened at the first interaction, submitted, claimed, then completed with evidence.
        const link = await mutate(guest.queryClient, startServiceRequestCaseMutationOptions(guestFeature), undefined);
        const startedRows = await expectDelivered(link.caseId, started.length);
        let rows = startedRows;
        const guestId = z.string().min(1).parse(rows[0]?.actor_id);
        expect(guestId).not.toBe(housekeeperId);
        expectCase(rows, link, guestId, null, started);

        const task = await mutate(guest.queryClient, createTaskMutationOptions(guestFeature), {
          category: 'house-keeping',
          content: 'Outbox live request',
          ...link,
        });
        rows = await expectDelivered(link.caseId, started.length + submitted.length);
        expectCase(rows, link, guestId, task.id, [...started, ...submitted]);
        // Appending to a case never rewrites or resends its earlier events.
        expect(rows.slice(0, started.length)).toEqual(startedRows);

        await expect(
          mutate(guest.queryClient, createTaskMutationOptions(guestFeature), {
            category: 'house-keeping',
            content: 'Outbox reused case',
            ...link,
          }),
        ).rejects.toMatchObject({ error: { kind: 'http', status: 409, code: 'TASK_PROCESS_CONFLICT' } });
        expect(requestsForCase(link.caseId)).toBe(1);
        expect(caseRows(link.caseId)).toHaveLength(started.length + submitted.length);

        await mutate(staff.queryClient, claimTaskMutationOptions(staff.dependencies()), task.id);
        rows = await expectDelivered(link.caseId, started.length + submitted.length + claimed.length);
        expectCase(rows, link, guestId, task.id, [...started, ...submitted, ...claimed]);
        await mutate(
          staff.queryClient,
          uploadTaskAttachmentMutationOptions({ ...staff.dependencies(), multipart: createBrowserMultipartPort() }),
          { id: task.id, purpose: 'evidence', file: evidence() },
        );
        expect(caseRows(link.caseId)).toHaveLength(started.length + submitted.length + claimed.length);
        await mutate(staff.queryClient, completeTaskMutationOptions(staff.dependencies()), task.id);
        rows = await expectDelivered(
          link.caseId,
          started.length + submitted.length + claimed.length + completed.length,
        );
        expectCase(rows, link, guestId, task.id, [...started, ...submitted, ...claimed, ...completed]);
        // The notice waits for the guest: seeing the completed request receives it and ends the case, once.
        await mutate(guest.queryClient, seeTaskCompletionMutationOptions(guestFeature), task.id);
        await mutate(guest.queryClient, seeTaskCompletionMutationOptions(guestFeature), task.id);
        rows = await expectDelivered(
          link.caseId,
          started.length + submitted.length + claimed.length + completed.length + noticed.length,
        );
        expectCase(rows, link, guestId, task.id, [...started, ...submitted, ...claimed, ...completed, ...noticed]);

        // Cancelled request: only the case guest can cancel; the instance aborts where its token waits.
        const cancelLink = await mutate(
          guest.queryClient,
          startServiceRequestCaseMutationOptions(guestFeature),
          undefined,
        );
        expect(cancelLink.caseId).not.toBe(link.caseId);
        const cancelled = await mutate(guest.queryClient, createTaskMutationOptions(guestFeature), {
          category: 'house-keeping',
          content: 'Outbox cancelled request',
          ...cancelLink,
        });
        await expectDelivered(cancelLink.caseId, started.length + submitted.length);
        await expect(
          mutate(manager.queryClient, cancelTaskMutationOptions(manager.dependencies()), cancelled.id),
        ).rejects.toMatchObject({ error: { kind: 'http', status: 403 } });
        expect(caseRows(cancelLink.caseId)).toHaveLength(started.length + submitted.length);
        await mutate(guest.queryClient, cancelTaskMutationOptions(guestFeature), cancelled.id);
        await expect(
          mutate(staff.queryClient, claimTaskMutationOptions(staff.dependencies()), cancelled.id),
        ).rejects.toMatchObject({ error: { kind: 'http', status: 409 } });
        rows = await expectDelivered(
          cancelLink.caseId,
          started.length + submitted.length + cancelledWaitingFirstClaim.length,
        );
        expectCase(rows, cancelLink, guestId, cancelled.id, [...started, ...submitted, ...cancelledWaitingFirstClaim]);
      } finally {
        await Promise.all([guest.dispose(), manager.dispose(), staff.dispose()]);
      }
    }, 90_000);

    it('keeps retryable events queued with backoff, settles rejections as failed and never resends them', async () => {
      const guest = runtime();
      const manager = runtime();
      try {
        await manager.login('manager');
        await adoptGuest(manager, guest, 'OUTBOX-RETRY');
        const start = () =>
          mutate(guest.queryClient, startServiceRequestCaseMutationOptions(guest.dependencies()), undefined);
        const statuses = async (eventId: string) =>
          (await deliveries())
            .filter((delivery) => JSON.parse(delivery.body).event_id === eventId)
            .map((delivery) => delivery.status);

        // DiFlow down (503): the events stay unsent with the first backoff, then are delivered once it recovers.
        await answerDiflowWith(503);
        const retried = await start();
        let rows = await eventually(
          () => caseRows(retried.caseId),
          (current) => current.length === started.length && current.every((row) => row.attempt_count === 1),
        );
        expect(rows.every((row) => row.attempt_count === 1 && row.sent_at === null && row.failed_at === null)).toBe(
          true,
        );
        expect(rows.every((row) => Date.parse(row.next_attempt_at) - Date.parse(row.created_at) >= 9_000)).toBe(true);
        // The dispatcher commits its claim/backoff BEFORE sending HTTP. A count of one is not proof that
        // DiFlow has received the attempt yet; keep the sink at 503 until every first delivery is observed.
        const firstDeliveries = await eventually(
          () => Promise.all(rows.map((row) => statuses(row.event_id))),
          (current) => current.every((history) => history.length === 1 && history[0] === 503),
        );
        expect(firstDeliveries).toEqual(rows.map(() => [503]));
        await answerDiflowWith(201);
        rows = await eventually(
          () => caseRows(retried.caseId),
          (current) => current.every((row) => row.sent_at !== null),
          30_000,
        );
        expect(rows.every((row) => row.sent_at !== null && row.failed_at === null && row.attempt_count === 2)).toBe(
          true,
        );
        for (const row of rows) expect(await statuses(row.event_id)).toEqual([503, 201]);

        // DiFlow rejects the contract (400): the events fail permanently.
        await answerDiflowWith(400);
        const rejected = await start();
        const failed = await eventually(
          () => caseRows(rejected.caseId),
          (current) => current.length === started.length && current.every((row) => row.failed_at !== null),
        );
        expect(failed.every((row) => row.failed_at !== null && row.sent_at === null && row.attempt_count === 1)).toBe(
          true,
        );

        // Duplicate (200) counts as delivered; a later dispatch leaves the failed events untouched.
        await answerDiflowWith(200);
        const duplicate = await start();
        rows = await eventually(
          () => caseRows(duplicate.caseId),
          (current) => current.length === started.length && current.every((row) => row.sent_at !== null),
        );
        expect(rows.every((row) => row.sent_at !== null && row.failed_at === null && row.attempt_count === 1)).toBe(
          true,
        );
        expect(caseRows(rejected.caseId)).toEqual(failed);
        for (const row of failed) expect(await statuses(row.event_id)).toEqual([400]);
      } finally {
        await answerDiflowWith(201);
        await Promise.all([guest.dispose(), manager.dispose()]);
      }
    }, 90_000);
  });
