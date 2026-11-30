import { describe, expect, it } from 'vitest';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import type { StoragePort } from '@repo/shared/platform';
import {
  PROCESS_STEP_MAX_ATTEMPTS,
  PROCESS_STEP_QUEUE_LIMIT,
  PROCESS_STEP_QUEUE_TTL_MS,
  PROCESS_STEP_RETRY_BASE_MS,
  PROCESS_STEP_RETRY_MAX_MS,
  createProcessStepClient,
} from './process-step-client';
import type { ProcessStepProblem } from './process-step-problem';

const ACCOMMODATION = 'acc 1';
const CASES = '/api/analytic/accommodations/acc%201/process-cases';
const STEPS = (caseId: string) => `${CASES}/${caseId}/steps`;

interface Recorded {
  method: string;
  path: string;
  body: string | undefined;
  headers: Headers;
  json: Record<string, unknown>;
}

type Answer = Response | Error;
const answer = (status: number, body: unknown = { applied: true }, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const offline = () => new TypeError('Failed to fetch');

/** A backend that opens cases `c1`, `c2`... and answers steps from a script; `network` flips between up and down. */
function harness() {
  const requests: Recorded[] = [];
  const script: ((request: Recorded) => Answer | Promise<Answer>)[] = [];
  let opened = 0;
  const server = {
    network: true,
    /** When set, opening answers with the case that is already open, opened this many ms before the answer. */
    reuseOpenedAgoMs: null as number | null,
    wall: () => Date.now(),
    stepAnswer: (): Answer => answer(200),
  };
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = typeof init?.body === 'string' ? init.body : undefined;
    const request: Recorded = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      body,
      headers: new Headers(init?.headers),
      json: body ? (JSON.parse(body) as Record<string, unknown>) : {},
    };
    requests.push(request);
    if (!server.network) throw offline();
    if (request.path === CASES) {
      if (server.reuseOpenedAgoMs !== null) {
        return answer(200, {
          processId: 'Process_CheckIn',
          version: 2,
          caseId: 'c1',
          openedAt: new Date(server.wall() - server.reuseOpenedAgoMs).toISOString(),
          created: false,
        });
      }
      opened += 1;
      return answer(201, {
        processId: 'Process_CheckIn',
        version: 2,
        caseId: `c${opened}`,
        openedAt: '2026-11-06T01:00:00Z',
        created: true,
      });
    }
    const next = script.shift();
    const reply = next ? await next(request) : server.stepAnswer();
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const client = createHttpClient({ baseUrl: 'https://api.test', fetcher });
  return { client, requests, script, server, steps: () => requests.filter((request) => request.path !== CASES) };
}

function memoryStorage(): StoragePort & { data: Map<string, string>; failing: boolean } {
  const data = new Map<string, string>();
  const port = {
    data,
    failing: false,
    async get(key: string) {
      if (port.failing) throw new Error('storage down');
      return data.get(key) ?? null;
    },
    async set(key: string, value: string) {
      if (port.failing) throw new Error('storage down');
      data.set(key, value);
    },
    async remove(key: string) {
      data.delete(key);
    },
  };
  return port;
}

/** Fake clocks and a timer the test fires by hand. */
function clocks() {
  const time = { mono: 1_000, wall: 1_700_000_000_000 };
  const timers: { delay: number; run: () => void; cancelled: boolean }[] = [];
  return {
    time,
    timers,
    now: () => time.mono,
    wallNow: () => time.wall,
    schedule: (run: () => void, delay: number) => {
      const timer = { delay, run, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    advance(ms: number) {
      time.mono += ms;
      time.wall += ms;
    },
    /** Fires the oldest timer still waiting. */
    async fire() {
      const timer = timers.find((candidate) => !candidate.cancelled);
      if (!timer) throw new Error('no timer waiting');
      timer.cancelled = true;
      timer.run();
      await settle();
    },
    waiting: () => timers.filter((timer) => !timer.cancelled),
  };
}

const settle = async () => {
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

function setup(options: { storage?: ReturnType<typeof memoryStorage>; scope?: string } = {}) {
  const backend = harness();
  const clock = clocks();
  const storage = options.storage ?? memoryStorage();
  const problems: ProcessStepProblem[] = [];
  const make = () =>
    createProcessStepClient({
      client: backend.client,
      storage,
      scope: options.scope ?? 'staff-1',
      onError: (problem) => problems.push(problem),
      now: clock.now,
      wallNow: clock.wallNow,
      schedule: clock.schedule,
    });
  return { ...backend, clock, storage, problems, make, steps: backend.steps };
}

const event = (elementId: string, lifecycle: 'SCHEDULE' | 'START' | 'COMPLETE' | 'ATE_ABORT' = 'START') => ({
  processId: 'Process_CheckIn',
  elementId,
  lifecycle,
});
const open = (client: ReturnType<ReturnType<typeof setup>['make']>) =>
  client.openCase({
    accommodationId: ACCOMMODATION,
    processId: 'Process_CheckIn',
    subject: { type: 'RESERVATION', id: 'r-1' },
  });
const queueOf = (storage: ReturnType<typeof memoryStorage>, caseId: string) => {
  const raw = [...storage.data.values()][0];
  const state = JSON.parse(raw ?? '{"cases":{}}') as {
    cases: Record<string, { seq: number; queue: Record<string, unknown>[] }>;
  };
  return state.cases[caseId]?.queue ?? [];
};

describe('openCase', () => {
  it('posts the process and subject as JSON and returns the case', async () => {
    const t = setup();
    const opened = await open(t.make());
    expect(opened).toEqual({
      processId: 'Process_CheckIn',
      version: 2,
      caseId: 'c1',
      openedAt: '2026-11-06T01:00:00Z',
      created: true,
    });
    expect(t.requests[0]).toMatchObject({
      method: 'POST',
      path: CASES,
      json: { processId: 'Process_CheckIn', subject: { type: 'RESERVATION', id: 'r-1' } },
    });
  });

  it.each(['BOOKING', 'RESERVATION', 'BOOKING_ROOM', 'CHECKIN_GROUP', 'ARRIVAL'] as const)(
    'opens a case about a %s subject',
    async (type) => {
      const t = setup();
      await t
        .make()
        .openCase({ accommodationId: ACCOMMODATION, processId: 'Process_CheckIn', subject: { type, id: 'x-1' } });
      expect(t.requests[0]).toMatchObject({ json: { subject: { type, id: 'x-1' } } });
    },
  );

  it("answers a subject that already has its case open with that case, and numbers this screen's steps from 1", async () => {
    const t = setup();
    const client = t.make();
    const first = await open(client);
    await client.step(first.caseId, event('A'));
    t.server.reuseOpenedAgoMs = 60_000;
    const again = await open(client);
    expect(again).toMatchObject({ caseId: 'c1', created: false });
    await client.step(again.caseId, event('A', 'COMPLETE'));
    // The same screen goes on from its last number: starting over would read as a replay of the first step.
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
  });

  it("counts a reused case's delayed step from the moment someone else opened it", async () => {
    const t = setup();
    t.server.wall = () => t.clock.time.wall;
    t.server.reuseOpenedAgoMs = 60_000;
    const client = t.make();
    const { caseId } = await open(client);
    t.clock.advance(1_500);
    t.server.network = false;
    await client.step(caseId, event('A'));
    expect(queueOf(t.storage, caseId)).toEqual([expect.objectContaining({ clientSeq: 1, clientElapsedMs: 61_500 })]);
  });

  it('rejects when the case cannot be opened and records nothing', async () => {
    const t = setup();
    t.server.network = false;
    await expect(open(t.make())).rejects.toBeInstanceOf(ApiRequestError);
    expect(t.storage.data.size).toBe(0);
  });
});

describe('adoptCase', () => {
  it('lets the steps of a case another endpoint opened go out, numbered from one, without opening anything', async () => {
    const t = setup();
    const client = t.make();
    await client.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    await client.step('g-1', event('A'));
    await client.step('g-1', event('A', 'COMPLETE'));
    expect(t.requests.map((request) => [request.path, request.json.clientSeq])).toEqual([
      [STEPS('g-1'), 1],
      [STEPS('g-1'), 2],
    ]);
  });

  it('keeps the counter of a case it already knows, so a second adoption never repeats a number', async () => {
    const t = setup();
    const client = t.make();
    await client.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    await client.step('g-1', event('A'));
    await client.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    await client.step('g-1', event('A', 'COMPLETE'));
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
  });

  it('continues the counter after a restart', async () => {
    const t = setup();
    const before = t.make();
    await before.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    await before.step('g-1', event('A'));
    before.dispose();
    const after = t.make();
    await after.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    await after.step('g-1', event('A', 'COMPLETE'));
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
  });

  it('stamps the time a step waited from the moment the case was adopted', async () => {
    const t = setup();
    const clock = t.clock;
    const client = t.make();
    await client.adoptCase({ accommodationId: ACCOMMODATION, caseId: 'g-1' });
    t.server.network = false;
    clock.advance(4_000);
    await client.step('g-1', event('A'));
    t.server.network = true;
    clock.advance(6_000);
    await client.flush();
    expect(t.steps().at(-1)?.json).toMatchObject({ clientSeq: 1, clientElapsedMs: 4_000 });
  });

  it('reports a step of a case nobody adopted', async () => {
    const t = setup();
    await t.make().step('never', event('A'));
    expect(t.problems.map((problem) => problem.reason)).toEqual(['unknown-case']);
    expect(t.requests).toEqual([]);
  });
});

describe('sequence numbers', () => {
  it('increase strictly per case and start again for another case', async () => {
    const t = setup();
    const client = t.make();
    const first = await open(client);
    const second = await open(client);
    await client.step(first.caseId, event('A'));
    await client.step(first.caseId, event('A', 'COMPLETE'));
    await client.step(second.caseId, event('B'));
    expect(t.steps().map((request) => [request.path, request.json.clientSeq])).toEqual([
      [STEPS('c1'), 1],
      [STEPS('c1'), 2],
      [STEPS('c2'), 1],
    ]);
  });

  it('continue after a restart instead of starting over', async () => {
    const t = setup();
    const before = t.make();
    const { caseId } = await open(before);
    await before.step(caseId, event('A'));
    await before.step(caseId, event('A', 'COMPLETE'));
    before.dispose();

    const after = t.make();
    await after.step(caseId, event('B'));
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2, 3]);
  });

  it('are saved before the step goes out, so a crash during the request cannot reuse one', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    let saved: number | undefined;
    t.script.push(() => {
      saved = (JSON.parse([...t.storage.data.values()][0] ?? '{}') as { cases: Record<string, { seq: number }> }).cases[
        caseId
      ]?.seq;
      return answer(200);
    });
    await client.step(caseId, event('A'));
    expect(saved).toBe(1);
  });

  it('are kept apart per scope', async () => {
    const storage = memoryStorage();
    const staff = setup({ storage, scope: 'staff-1' });
    const other = setup({ storage, scope: 'staff-2' });
    const { caseId } = await open(staff.make());
    await other.make().step(caseId, event('A'));
    expect(other.steps()).toHaveLength(0);
    expect(other.problems.map((problem) => problem.reason)).toEqual(['unknown-case']);
  });
});

describe('sending', () => {
  it('goes out at once without an elapsed time, as a non-empty JSON body', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.clock.advance(4_000);
    await client.step(caseId, { ...event('A', 'ATE_ABORT'), next: 'Z' });
    expect(t.steps()).toHaveLength(1);
    expect(t.steps()[0]?.json).toEqual({
      processId: 'Process_CheckIn',
      elementId: 'A',
      lifecycle: 'ATE_ABORT',
      next: 'Z',
      clientSeq: 1,
    });
  });

  it('never sends a request without a body', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    t.server.network = true;
    await client.flush();
    await client.step(caseId, event('B'));
    expect(t.requests.length).toBeGreaterThan(3);
    for (const request of t.requests) {
      expect(request.method).toBe('POST');
      expect(request.body).toBeTypeOf('string');
      expect(request.body?.length).toBeGreaterThan(2);
      expect(request.headers.get('content-type')).toBe('application/json');
    }
  });

  it('keeps the order of a case when the screen reports several steps without waiting', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    const gates: (() => void)[] = [];
    t.script.push(
      () => new Promise<Answer>((resolve) => gates.push(() => resolve(answer(200)))),
      () => answer(200),
    );
    const first = client.step(caseId, event('A', 'COMPLETE'));
    const second = client.step(caseId, event('B', 'SCHEDULE'));
    await settle();
    expect(t.steps()).toHaveLength(1);
    t.clock.advance(250);
    gates[0]?.();
    await Promise.all([first, second]);
    expect(t.steps().map((request) => request.json.elementId)).toEqual(['A', 'B']);
    // Only the step that had to wait says when it happened.
    expect(t.steps().map((request) => request.json.clientElapsedMs)).toEqual([undefined, 0]);
  });

  it('never throws into the screen: an unknown case or a failing store only reports', async () => {
    const t = setup();
    const client = t.make();
    await expect(client.step('nope', event('A'))).resolves.toBeUndefined();
    const { caseId } = await open(client);
    t.storage.failing = true;
    await expect(client.step(caseId, event('A'))).resolves.toBeUndefined();
    expect(t.steps()).toHaveLength(1);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['unknown-case', 'storage']);
  });

  it('survives an onError that throws', async () => {
    const t = setup();
    const client = createProcessStepClient({
      client: t.client,
      storage: t.storage,
      scope: 's',
      onError: () => {
        throw new Error('logger down');
      },
      now: t.clock.now,
      wallNow: t.clock.wallNow,
      schedule: t.clock.schedule,
    });
    await expect(client.step('nope', event('A'))).resolves.toBeUndefined();
  });
});

describe('a failed send', () => {
  it('queues on a network error with the monotonic time since the case opened', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.clock.advance(1_500);
    t.server.network = false;
    await client.step(caseId, event('A'));
    expect(queueOf(t.storage, caseId)).toEqual([
      expect.objectContaining({ elementId: 'A', clientSeq: 1, clientElapsedMs: 1_500, attempts: 0 }),
    ]);
  });

  it('measures elapsed time on the monotonic clock, not the wall clock', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.clock.time.mono += 2_000;
    // The user (or NTP) moves the wall clock back an hour while the case is open.
    t.clock.time.wall -= 3_600_000;
    t.server.network = false;
    await client.step(caseId, event('A'));
    expect(queueOf(t.storage, caseId)[0]).toMatchObject({ clientElapsedMs: 2_000 });
  });

  it('falls back to the wall clock for a case opened before a restart, where no monotonic mark survives', async () => {
    const t = setup();
    const before = t.make();
    const { caseId } = await open(before);
    before.dispose();
    t.clock.time.mono = 5; // the new process has a new monotonic origin
    t.clock.time.wall += 9_000;
    t.server.network = false;
    await t.make().step(caseId, event('A'));
    expect(queueOf(t.storage, caseId)[0]).toMatchObject({ clientElapsedMs: 9_000 });
  });

  it('queues later steps of the case behind it instead of sending them out of order', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A', 'COMPLETE'));
    const sent = t.steps().length;
    t.server.network = true;
    await client.step(caseId, event('B', 'SCHEDULE'));
    expect(t.steps()).toHaveLength(sent);
    expect(queueOf(t.storage, caseId).map((step) => step.clientSeq)).toEqual([1, 2]);
  });

  it('resends in clientSeq order on flush, with the elapsed time each step had, and empties the queue', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    t.clock.advance(100);
    await client.step(caseId, event('A', 'COMPLETE'));
    t.clock.advance(100);
    await client.step(caseId, event('B', 'SCHEDULE'));
    t.clock.advance(100);
    await client.step(caseId, event('B', 'START'));
    t.server.network = true;
    t.requests.length = 0;
    await client.flush();
    expect(
      t.steps().map((request) => [request.json.clientSeq, request.json.elementId, request.json.clientElapsedMs]),
    ).toEqual([
      [1, 'A', 100],
      [2, 'B', 200],
      [3, 'B', 300],
    ]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('resends what a previous run left behind when the app starts', async () => {
    const t = setup();
    const before = t.make();
    const { caseId } = await open(before);
    t.server.network = false;
    await before.step(caseId, event('A'));
    before.dispose();
    t.server.network = true;
    t.requests.length = 0;
    const after = t.make();
    await after.flush();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('retries on its own with a doubling, capped backoff while the network stays down', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    for (let index = 0; index < 12; index += 1) await t.clock.fire();
    const delays = t.clock.timers.map((timer) => timer.delay);
    expect(delays.slice(0, 4)).toEqual([2, 4, 8, 16].map((seconds) => seconds * 1000));
    expect(Math.max(...delays)).toBe(PROCESS_STEP_RETRY_MAX_MS);
    expect(delays[0]).toBe(PROCESS_STEP_RETRY_BASE_MS);
    // An unreachable network never uses the step up: it is still waiting.
    expect(queueOf(t.storage, caseId)).toHaveLength(1);
    t.server.network = true;
    await t.clock.fire();
    expect(queueOf(t.storage, caseId)).toEqual([]);
    expect(t.clock.waiting()).toHaveLength(0);
  });

  it('retries a 5xx, 408 and 429 and honors Retry-After for 429', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(
      () => answer(503, { message: 'down' }),
      () => answer(408, { message: 'slow' }),
      () => answer(429, { message: 'wait' }, { 'retry-after': '30' }),
    );
    await client.step(caseId, event('A'));
    await t.clock.fire();
    await t.clock.fire();
    expect(t.clock.timers.map((timer) => timer.delay)).toEqual([2_000, 4_000, 30_000]);
    expect(t.problems).toEqual([]);
    await t.clock.fire();
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('is dropped after the retry budget when the server keeps failing', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.stepAnswer = () => answer(500, { message: 'boom' });
    await client.step(caseId, event('A'));
    for (let attempt = 1; attempt < PROCESS_STEP_MAX_ATTEMPTS; attempt += 1) await t.clock.fire();
    expect(t.problems.map((problem) => problem.reason)).toEqual(['exhausted']);
    expect(queueOf(t.storage, caseId)).toEqual([]);
    expect(t.steps()).toHaveLength(PROCESS_STEP_MAX_ATTEMPTS);
    expect(t.clock.waiting()).toHaveLength(0);
  });

  it('expires a step that waited longer than a case is worth', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    t.clock.advance(PROCESS_STEP_QUEUE_TTL_MS + 1);
    t.server.network = true;
    t.requests.length = 0;
    await client.flush();
    expect(t.steps()).toHaveLength(0);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['expired']);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('refuses to queue past the per-case limit', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    for (let index = 0; index <= PROCESS_STEP_QUEUE_LIMIT + 1; index += 1)
      await client.step(caseId, event(`E${index}`));
    expect(queueOf(t.storage, caseId)).toHaveLength(PROCESS_STEP_QUEUE_LIMIT);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['queue-full', 'queue-full']);
  });
});

describe('a step the app was killed in the middle of sending', () => {
  it('is journaled before the request and goes out again, in order, when the next client starts', async () => {
    const t = setup();
    const before = t.make();
    const { caseId } = await open(before);
    // The request never answers: the app is gone before it does.
    t.script.push(() => new Promise<Answer>(() => undefined));
    void before.step(caseId, event('A'));
    await settle();
    expect(queueOf(t.storage, caseId).map((step) => step.clientSeq)).toEqual([1]);

    t.requests.length = 0;
    const after = t.make();
    await after.flush();
    expect(t.steps().map((request) => [request.json.elementId, request.json.clientSeq])).toEqual([['A', 1]]);
    expect(typeof t.steps()[0]?.json.clientElapsedMs).toBe('number');
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('is removed only once the request is answered with a 2xx', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    let during: number[] = [];
    t.script.push(() => {
      during = queueOf(t.storage, caseId).map((step) => Number(step.clientSeq));
      return answer(200);
    });
    await client.step(caseId, event('A'));
    expect(during).toEqual([1]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });
});

describe('answers that are final', () => {
  it.each([400, 403, 404, 409, 422])('drops a %i, reports it and never retries', async (status) => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(() => answer(status, { code: 'ANALYTIC_PROCESS_STEP_CONFLICT', message: 'no' }));
    await client.step(caseId, event('A'));
    expect(t.problems.map((problem) => [problem.reason, problem.status])).toEqual([['rejected', status]]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
    expect(t.clock.waiting()).toHaveLength(0);
    // The number stays used: the next step does not reuse it.
    await client.step(caseId, event('B'));
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
  });

  it('drops a queued step the server refuses and goes on with the ones behind it', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    await client.step(caseId, event('B'));
    t.server.network = true;
    t.script.push(
      () => answer(409, { message: 'wrong position' }),
      () => answer(200),
    );
    t.requests.length = 0;
    await client.flush();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['rejected']);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });
});

describe('a 401 that the session renewal did not cure', () => {
  it('keeps every step saved, sends nothing more and reports nothing until the next flush', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(() => answer(401, { code: 'UNAUTHENTICATED', message: 'no session' }));
    await client.step(caseId, event('A'));
    await client.step(caseId, event('B'));
    await t.clock.fire();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1]);
    expect(queueOf(t.storage, caseId).map((step) => step.clientSeq)).toEqual([1, 2]);
    expect(t.problems).toEqual([]);

    t.requests.length = 0;
    await client.flush();
    expect(t.steps().map((request) => [request.json.clientSeq, 'clientElapsedMs' in request.json])).toEqual([
      [1, true],
      [2, true],
    ]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('holds back the queue of a flush too, and the first flush after it sends again', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    await client.step(caseId, event('B'));
    t.server.network = true;
    t.script.push(() => answer(401, { message: 'no session' }));
    t.requests.length = 0;
    await client.flush();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1]);
    expect(queueOf(t.storage, caseId).map((step) => step.clientSeq)).toEqual([1, 2]);
    expect(queueOf(t.storage, caseId)[0]?.attempts).toBe(0);
    expect(t.problems).toEqual([]);

    t.requests.length = 0;
    await client.flush();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });
});

describe('replays', () => {
  it('treat applied:false as recorded and take the step off the queue without a report', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    // The response of the first attempt was lost: the server applied it, the client saw a network error.
    t.script.push(() => offline());
    await client.step(caseId, event('A'));
    expect(queueOf(t.storage, caseId)).toHaveLength(1);
    t.script.push(() => answer(200, { applied: false }));
    t.requests.length = 0;
    await client.flush();
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1]);
    expect(queueOf(t.storage, caseId)).toEqual([]);
    expect(t.problems).toEqual([]);
  });

  it('resend the same number and content, so the server can recognise the replay', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(() => offline());
    await client.step(caseId, { ...event('A', 'COMPLETE'), next: 'B' });
    t.clock.advance(700);
    t.requests.length = 0;
    await client.flush();
    const [resent] = t.steps();
    expect(resent?.json).toMatchObject({ elementId: 'A', lifecycle: 'COMPLETE', next: 'B', clientSeq: 1 });
  });
});

describe('dispose', () => {
  it('stops retrying and leaves the waiting steps saved', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.step(caseId, event('A'));
    client.dispose();
    expect(t.clock.waiting()).toHaveLength(0);
    await client.step(caseId, event('B'));
    await client.flush();
    expect(queueOf(t.storage, caseId)).toHaveLength(1);
  });
});

describe('abandon', () => {
  const dismissal = { processId: 'Process_Checkout', reason: 'guest_cancelled' } as const;
  const ABANDON = (caseId: string) => `${CASES}/${caseId}/abandon`;

  it('posts the reason to the abandon endpoint after the steps that came before it, without a client sequence', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(() => answer(200));
    t.script.push(() => answer(200, { abandoned: true }));
    await client.step(caseId, event('A'));
    await client.abandon(caseId, dismissal);
    expect(t.steps().map((request) => request.path)).toEqual([STEPS(caseId), ABANDON(caseId)]);
    expect(t.steps()[1]?.json).toEqual({ processId: 'Process_Checkout', reason: 'guest_cancelled' });
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('keeps a dismissal that could not go out and sends it, with the time it happened, when the network is back', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.server.network = false;
    await client.abandon(caseId, dismissal);
    expect(queueOf(t.storage, caseId)).toHaveLength(1);
    t.clock.advance(30_000);
    t.server.network = true;
    t.script.push(() => answer(200, { abandoned: true }));
    await client.flush();
    const sent = t.steps().at(-1);
    expect(sent?.path).toBe(ABANDON(caseId));
    expect(sent?.json).toEqual({ processId: 'Process_Checkout', reason: 'guest_cancelled', clientElapsedMs: 0 });
    expect(queueOf(t.storage, caseId)).toEqual([]);
  });

  it('drops a refused dismissal and reports it, like a refused step', async () => {
    const t = setup();
    const client = t.make();
    const { caseId } = await open(client);
    t.script.push(() => answer(403, { message: 'no' }));
    await client.abandon(caseId, dismissal);
    expect(queueOf(t.storage, caseId)).toEqual([]);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['rejected']);
  });
});

describe('persistence', () => {
  it('keeps working for the session when the store is unreadable and reports once', async () => {
    const storage = memoryStorage();
    storage.failing = true;
    const t = setup({ storage });
    const client = t.make();
    const { caseId } = await open(client);
    await client.step(caseId, event('A'));
    await client.step(caseId, event('B'));
    expect(t.steps().map((request) => request.json.clientSeq)).toEqual([1, 2]);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['storage']);
  });

  it('discards a corrupt document and reports it', async () => {
    const storage = memoryStorage();
    storage.data.set('stayflow:process-steps:v1:staff-1', '{"version":2}');
    const t = setup({ storage });
    const client = t.make();
    await open(client);
    expect(t.problems.map((problem) => problem.reason)).toEqual(['storage']);
  });
});
