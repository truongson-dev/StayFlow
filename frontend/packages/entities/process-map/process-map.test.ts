import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient, type EventStreamClient, type SSEEvent } from '@repo/shared/api';
import {
  arrangeProcessSummaries,
  processOverview,
  elementStatuses,
  processMapHeat,
  processMapSchema,
  rankedTransitions,
  transitionFlowIds,
  type ProcessDetection,
} from './model/process-map';
import {
  advanceTokenBoard,
  caseHue,
  emptyTokenBoard,
  finishTokenMove,
  playingTokenMoves,
  standingTokens,
  tokenMoveRoute,
} from './model/process-tokens';
import { processMapKeys, processMapQueryOptions, processSummariesQueryOptions } from './api/process-map-query';
import { createProcessActivitySubscription } from './api/process-map-stream';

const transition = {
  fromElementId: 'A',
  elementId: 'B',
  status: 'RED',
  score: 0.9,
  confidence: 1,
  currentCount: 5,
  baselineCount: 5,
  currentMedianSeconds: 60,
  baselineMedianSeconds: 10,
  slowdownRatio: 6,
  delayedCount: 4,
  reasons: ['latency'],
};
const map = {
  processId: 'Process_GuestServiceRequest',
  processVersion: 1,
  name: 'Guest request',
  nodes: [
    {
      id: 'B',
      type: 'userTask',
      name: null,
      eventDefinition: null,
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      labelBounds: null,
    },
  ],
  edges: [
    {
      id: 'F',
      sourceId: 'A',
      targetId: 'B',
      name: null,
      waypoints: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      labelBounds: null,
    },
  ],
  detection: { processVersion: 1, unlocked: true, finishedCases: 40, requiredCases: 30, transitions: [transition] },
  analysisEnabled: true,
};

describe('process map contract', () => {
  it('accepts a map without detection and unknown BPMN kinds, but rejects unknown statuses', () => {
    expect(processMapSchema.parse({ ...map, detection: null }).detection).toBeNull();
    // An installation without DiFlow says so; a response that does not is not this contract.
    expect(processMapSchema.parse({ ...map, detection: null, analysisEnabled: false }).analysisEnabled).toBe(false);
    expect(processMapSchema.safeParse({ ...map, analysisEnabled: undefined }).success).toBe(false);
    expect(processMapSchema.safeParse({ ...map, nodes: [{ ...map.nodes[0], type: 'callActivity' }] }).success).toBe(
      true,
    );
    expect(
      processMapSchema.safeParse({
        ...map,
        detection: { ...map.detection, transitions: [{ ...transition, status: 'PURPLE' }] },
      }).success,
    ).toBe(false);
  });
  it('colors each element by its worst arriving transition only while the detector is unlocked', () => {
    const detection = processMapSchema.parse({
      ...map,
      detection: {
        ...map.detection,
        transitions: [
          { ...transition, status: 'YELLOW', score: 0.4 },
          transition,
          { ...transition, elementId: 'C', status: 'INSUFFICIENT_DATA', score: null },
        ],
      },
    }).detection as ProcessDetection;
    expect(elementStatuses(detection)).toEqual({ B: 'RED', C: 'INSUFFICIENT_DATA' });
    expect(rankedTransitions(detection).map((row) => row.score)).toEqual([0.9, 0.4]);
    expect(elementStatuses({ ...detection, unlocked: false })).toEqual({});
    expect(rankedTransitions(null)).toEqual([]);
  });
  it('heats the flows a transition travels, through gateways but never through another activity', () => {
    const shape = (id: string, type: string) => ({ ...map.nodes[0], id, type });
    const flow = (id: string, sourceId: string, targetId: string) => ({ ...map.edges[0], id, sourceId, targetId });
    const routed = processMapSchema.parse({
      ...map,
      nodes: [shape('A', 'userTask'), shape('G', 'exclusiveGateway'), shape('B', 'userTask'), shape('C', 'userTask')],
      edges: [flow('A-G', 'A', 'G'), flow('G-B', 'G', 'B'), flow('G-C', 'G', 'C'), flow('C-B', 'C', 'B')],
      detection: {
        ...map.detection,
        transitions: [
          transition,
          { ...transition, fromElementId: 'C', status: 'GREEN' },
          { ...transition, fromElementId: null, elementId: 'A', status: 'INSUFFICIENT_DATA' },
        ],
      },
    });
    expect(transitionFlowIds(routed, 'A', 'B')).toEqual(['A-G', 'G-B']);
    expect(transitionFlowIds(routed, 'B', 'A')).toEqual([]);
    expect(processMapHeat(routed)).toEqual({ B: 'danger', 'A-G': 'danger', 'G-B': 'danger', 'C-B': 'success' });
    expect(processMapHeat({ ...routed, detection: null })).toEqual({});
  });
  it('lists processes worst first, narrows by group and finds Vietnamese names without marks', async () => {
    const summary = (processId: string, name: string, status: string | null) => ({
      processId,
      processVersion: 1,
      name,
      description: null,
      status,
      attentionCount: status ? 0 : null,
      activeCount: status ? 3 : null,
    });
    const items = [
      summary('P_Out', 'Trả phòng', 'GREEN'),
      summary('P_In', 'Nhận phòng', null),
      summary('P_Req', 'Yêu cầu dịch vụ', 'RED'),
      summary('P_Clean', 'Dọn phòng', 'INSUFFICIENT_DATA'),
      summary('P_Bill', 'Đối soát', 'YELLOW'),
    ];
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items, analysisEnabled: true }));
    const queryClient = new QueryClient();
    const list = await queryClient.fetchQuery(
      processSummariesQueryOptions(createHttpClient({ baseUrl: 'https://api.test', fetcher }), 's', 'h/1'),
    );
    expect(list.analysisEnabled).toBe(true);
    const listed = list.items;
    expect(String(fetcher.mock.calls[0]?.[0])).toBe('https://api.test/api/analytic/accommodations/h%2F1/process-maps');
    expect(queryClient.getQueryData(processMapKeys.list('s', 'h/1'))).toBe(list);
    expect(arrangeProcessSummaries(listed).map((item) => item.processId)).toEqual([
      'P_Req',
      'P_Bill',
      'P_Out',
      'P_Clean',
      'P_In',
    ]);
    expect(arrangeProcessSummaries(listed, { group: 'attention' }).map((item) => item.processId)).toEqual([
      'P_Req',
      'P_Bill',
    ]);
    expect(arrangeProcessSummaries(listed, { group: 'unscored' }).map((item) => item.processId)).toEqual([
      'P_Clean',
      'P_In',
    ]);
    expect(arrangeProcessSummaries(listed, { search: ' doi SOAT ' }).map((item) => item.processId)).toEqual(['P_Bill']);
    expect(arrangeProcessSummaries(listed, { search: 'p_req', group: 'healthy' })).toEqual([]);
    expect(listed.map((item) => item.processId)).toEqual(['P_Out', 'P_In', 'P_Req', 'P_Clean', 'P_Bill']);
    const overview = processOverview(listed, 1);
    expect(overview).toMatchObject({
      total: 5,
      attention: 2,
      healthy: 1,
      unscored: 2,
      unanswered: 1,
      worst: 'RED',
      activeCount: 12,
    });
    expect(overview.leading.map((item) => item.processId)).toEqual(['P_Req']);
    expect(processOverview(listed.filter((item) => item.status === 'GREEN'))).toMatchObject({
      attention: 0,
      worst: 'GREEN',
      leading: [],
    });
    expect(processOverview(listed.filter((item) => item.status === null))).toMatchObject({
      unscored: 1,
      unanswered: 1,
      worst: null,
      activeCount: null,
    });
    expect(processOverview([])).toMatchObject({ total: 0, worst: null, activeCount: null, leading: [] });
    queryClient.clear();
  });
  it('reads the accommodation map under a session-scoped key', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(map));
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
    const queryClient = new QueryClient();
    const result = await queryClient.fetchQuery(processMapQueryOptions(client, 's', 'h/1', 'P 1'));
    expect(result.nodes).toHaveLength(1);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe(
      'https://api.test/api/analytic/accommodations/h%2F1/process-maps/P%201',
    );
    expect(queryClient.getQueryData(processMapKeys.map('other', 'h/1', 'P 1'))).toBeUndefined();
    queryClient.clear();
  });
});

describe('process activity SSE lifecycle', () => {
  it('refreshes history only for newly completed traces, not step updates, duplicate snapshots or cancellation', async () => {
    let emit: ((event: SSEEvent) => void) | undefined;
    const onCompleted = vi.fn();
    const queryClient = new QueryClient();
    const client: EventStreamClient = {
      subscribe: async (_, options) => {
        emit = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const subscription = createProcessActivitySubscription({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      processId: 'P',
      onCompleted,
    });
    const pending = subscription.start();
    const send = (status: string, lastSequence: number, caseId = 'case') =>
      emit?.({
        event: 'activity',
        data: JSON.stringify({ activeTokens: {}, cases: [{ caseId, status, lastSequence, steps: [] }] }),
      });
    send('RUNNING', 1);
    send('RUNNING', 2);
    send('CANCELLED', 3);
    expect(onCompleted).not.toHaveBeenCalled();
    send('COMPLETED', 4);
    send('COMPLETED', 4);
    expect(onCompleted).toHaveBeenCalledTimes(1);
    send('COMPLETED', 1, 'another');
    expect(onCompleted).toHaveBeenCalledTimes(2);
    subscription.stop();
    await pending;
    send('COMPLETED', 2, 'after-stop');
    expect(onCompleted).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });

  it('stores only valid activity snapshots for its own scope and ignores callbacks after stop', async () => {
    let event: ((e: SSEEvent) => void) | undefined;
    const client: EventStreamClient = {
      subscribe: async (path, options) => {
        expect(path).toBe('/api/analytic/accommodations/h/process-maps/P/stream');
        event = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const queryClient = new QueryClient();
    const statuses: string[] = [];
    const key = processMapKeys.activity('s', 'h', 'P');
    const subscription = createProcessActivitySubscription({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      processId: 'P',
      onStatus: (status) => statuses.push(status),
    });
    const pending = subscription.start();
    event?.({ event: 'message', data: '{"activeTokens":{"A":1}}' });
    event?.({ event: 'activity', data: 'broken' });
    event?.({ event: 'activity', data: '{"activeTokens":{"A":-1}}' });
    expect(queryClient.getQueryData(key)).toBeUndefined();
    event?.({ event: 'activity', data: '{"activeTokens":{"A":2}}' });
    expect(queryClient.getQueryData(key)).toEqual({ activeTokens: { A: 2 }, cases: [] });
    expect(statuses).toEqual(['connecting', 'live']);
    expect(queryClient.getQueryData(processMapKeys.activity('new', 'h', 'P'))).toBeUndefined();
    subscription.stop();
    await pending;
    event?.({ event: 'activity', data: '{"activeTokens":{"A":9}}' });
    expect(queryClient.getQueryData(key)).toEqual({ activeTokens: { A: 2 }, cases: [] });
    queryClient.clear();
  });
  it('reports a snapshot it cannot read instead of dropping it silently, and keeps the one it holds', async () => {
    let event: ((e: SSEEvent) => void) | undefined;
    const client: EventStreamClient = {
      subscribe: async (_, options) => {
        event = options.onEvent;
        await new Promise<void>((resolve) =>
          options.signal?.addEventListener('abort', () => resolve(), { once: true }),
        );
      },
    };
    const queryClient = new QueryClient();
    const errors: unknown[] = [];
    const subscription = createProcessActivitySubscription({
      client,
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      processId: 'P',
      onError: (error) => errors.push(error),
    });
    const pending = subscription.start();
    event?.({ event: 'activity', data: '{"activeTokens":{"A":2}}' });
    event?.({ event: 'activity', data: 'broken' });
    event?.({ event: 'activity', data: '{"activeTokens":{"A":-1}}' });
    event?.({ event: 'heartbeat', data: 'ignored' });
    expect(errors).toHaveLength(2);
    expect(errors.every((error) => error instanceof ApiRequestError && error.error.kind === 'validation')).toBe(true);
    expect(queryClient.getQueryData(processMapKeys.activity('s', 'h', 'P'))).toEqual({
      activeTokens: { A: 2 },
      cases: [],
    });
    subscription.stop();
    await pending;
    queryClient.clear();
  });

  it('starts the backoff over after a connection that delivered a snapshot, not after one that only opened', async () => {
    vi.useFakeTimers();
    try {
      const times: number[] = [];
      let served = 0;
      const subscribe = vi.fn<EventStreamClient['subscribe']>(async (_, options) => {
        times.push(Date.now());
        // The first two connections open and end; the third serves a snapshot before it ends; the rest only open.
        if (times.length === 3) {
          options.onEvent({ event: 'activity', data: '{"activeTokens":{}}' });
          served++;
        }
      });
      const subscription = createProcessActivitySubscription({
        client: { subscribe },
        queryClient: new QueryClient(),
        sessionScope: 's',
        accommodationId: 'h',
        processId: 'P',
        maxReconnects: 10,
      });
      const pending = subscription.start();
      await vi.advanceTimersByTimeAsync(1000 + 2000 + 1000 + 2000 + 4000 + 8000);
      subscription.stop();
      await pending;
      expect(served).toBe(1);
      expect(times.slice(1).map((time, index) => time - times[index]!)).toEqual([1000, 2000, 1000, 2000, 4000, 8000]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reconnects clean EOF finitely, but stops on forbidden instead of looping', async () => {
    const subscribe = vi.fn<EventStreamClient['subscribe']>(async () => {});
    const queryClient = new QueryClient();
    const statuses: string[] = [];
    await createProcessActivitySubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      processId: 'P',
      retryDelayMs: 0,
      maxReconnects: 2,
      onStatus: (status) => statuses.push(status),
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(3);
    expect(statuses).toEqual([
      'connecting',
      'reconnecting',
      'reconnecting',
      'reconnecting',
      'reconnecting',
      'reconnecting',
      'disconnected',
    ]);
    subscribe.mockClear().mockRejectedValue(new ApiRequestError({ kind: 'http', status: 403, message: 'Forbidden' }));
    const forbiddenStatuses: string[] = [];
    await createProcessActivitySubscription({
      client: { subscribe },
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      processId: 'P',
      onStatus: (status) => forbiddenStatuses.push(status),
    }).start();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(forbiddenStatuses).toEqual(['connecting', 'disconnected']);
  });
});

describe('process tokens', () => {
  const step = (elementId: string, sequence: number, status = 'ACTIVE', incomingFlowIds: string[] = []) => ({
    elementId,
    sequence,
    incomingFlowIds,
    status,
    enteredAt: `2026-09-19T01:0${sequence}:00Z`,
  });
  const running = (caseId: string, lastSequence: number, steps: ReturnType<typeof step>[], status = 'RUNNING') => ({
    caseId,
    status,
    lastSequence,
    steps,
  });
  const snapshot = (...cases: ReturnType<typeof running>[]) => ({ activeTokens: {}, cases });

  it('shows where tokens stand on the first snapshot and replays only what moved afterwards', () => {
    const first = advanceTokenBoard(
      emptyTokenBoard,
      snapshot(running('old', 2, [step('B', 2)]), running('new', 1, [step('B', 1)])),
    );
    expect(first.queue).toEqual([]);
    expect(standingTokens(first).B?.map((token) => token.caseId)).toEqual(['new', 'old']);
    expect(standingTokens(first).B?.[0]?.hue).toBe(caseHue('new'));
    const moved = advanceTokenBoard(
      first,
      snapshot(
        running('old', 2, [step('B', 2)]),
        running('new', 3, [step('B', 1, 'COMPLETED'), step('C', 3, 'ACTIVE', ['F'])]),
      ),
    );
    expect(moved.queue.map((move) => [move.caseId, move.steps.map((item) => item.elementId), move.ending])).toEqual([
      ['new', ['C'], null],
    ]);
    expect(Object.keys(standingTokens(moved))).toEqual(['B']);
    const done = finishTokenMove(moved, moved.queue[0]?.id ?? '');
    expect(standingTokens(done).C?.map((token) => token.caseId)).toEqual(['new']);
    expect(finishTokenMove(done, 'unknown')).toBe(done);
  });
  it('shows returned work paused in place and clears the pause when another worker resumes it', () => {
    const current = (lastSequence: number, lifecycle: string) =>
      snapshot(
        running('returned', lastSequence, [{ ...step('B', 1), lifecycle }] as (ReturnType<typeof step> & {
          lifecycle: string;
        })[]),
      );
    let board = advanceTokenBoard(emptyTokenBoard, current(1, 'START'));
    expect(standingTokens(board).B?.[0]?.paused).toBe(false);
    board = advanceTokenBoard(board, current(2, 'SUSPEND'));
    expect(standingTokens(board).B?.[0]?.paused).toBe(true);
    expect(board.queue).toEqual([]);
    board = advanceTokenBoard(board, current(3, 'RESUME'));
    expect(standingTokens(board).B?.[0]?.paused).toBe(false);
    expect(board.queue).toEqual([]);
  });
  it('queues a second replay behind the first of the same case and forgets a case once it ended', () => {
    let board = advanceTokenBoard(emptyTokenBoard, snapshot(running('a', 1, [step('B', 1)])));
    board = advanceTokenBoard(board, snapshot(running('a', 2, [step('C', 2)])));
    board = advanceTokenBoard(board, snapshot(running('a', 3, [step('C', 2, 'ABORTED')], 'CANCELLED')));
    expect(board.queue.map((move) => move.ending)).toEqual([null, 'cancelled']);
    expect(board.queue[1]?.lastElementId).toBe('C');
    expect(playingTokenMoves(board).map((move) => move.id)).toEqual([board.queue[0]?.id]);
    expect(
      advanceTokenBoard(board, snapshot(running('a', 3, [step('C', 2, 'ABORTED')], 'CANCELLED'))).queue,
    ).toHaveLength(2);
  });
  it('routes a replay along the drawn flow, straight to a node without one, and from the last node when a case only ended', () => {
    const move = { id: 'm', caseId: 'a', hue: 0, ending: null, lastElementId: 'B' };
    expect(tokenMoveRoute(map, { ...move, steps: [step('B', 2, 'ACTIVE', ['missing', 'F'])] })).toEqual(
      map.edges[0]?.waypoints,
    );
    expect(tokenMoveRoute(map, { ...move, steps: [step('B', 2)] })).toEqual([{ x: 50, y: 40 }]);
    expect(tokenMoveRoute(map, { ...move, steps: [], ending: 'completed' })).toEqual([{ x: 50, y: 40 }]);
    expect(tokenMoveRoute(map, { ...move, steps: [step('Gone', 2)] })).toEqual([{ x: 50, y: 40 }]);
  });
});
