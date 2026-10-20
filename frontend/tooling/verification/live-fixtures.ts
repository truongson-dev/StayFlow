import { createRecoverPassword, type RequestPasswordResetInput } from '../../packages/features/recover-password/index';
import { z } from 'zod';
import { MutationObserver, type MutationObserverOptions, type QueryClient } from '@tanstack/react-query';
import {
  createHttpClient,
  createQueryClient,
  type ApiResult,
  type HttpClient,
  type HttpRequestOptions,
} from '../../packages/shared/api/index';
import { createSessionStore } from '../../packages/entities/session/index';
import { createSignIn, type RequestEmailOtpInput, type SignIn } from '../../packages/features/sign-in/index';
import { myWorkShiftQueryOptions } from '../../packages/entities/staff/index';
import { startWorkShiftMutationOptions } from '../../packages/features/start-work-shift/index';
import { createSignOut } from '../../packages/features/sign-out/index';
import { createConfigureRoom } from '../../packages/features/configure-room/index';
import { createWalkInMutationOptions } from '../../packages/features/create-walk-in/index';
import { checkInStayMutationOptions } from '../../packages/features/check-in-stay/index';
import { bounded, boundedProcess, fixtureDeadlines } from './bounded';

export const accommodationId = 'dev-hotel-a';
export const fixturePassword = 'DevStaff-2026!';
export function mutate<Data, Variables>(
  queryClient: QueryClient,
  options: MutationObserverOptions<Data, Error, Variables>,
  variables: Variables,
) {
  const observer = new MutationObserver(queryClient, options);
  return observer.mutate(variables).finally(() => observer.reset());
}
export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing disposable verification variable ${name}`);
  return value;
}
/** Logins from the development seed (`backend/src/main/resources/db/seeds`), per fixture hotel. */
export const fixtureEmails = {
  a: {
    owner: 'tung.nguyen@songhan.diid.vn',
    manager: 'huong.pham@songhan.diid.vn',
    receptionist: 'thu.tran@songhan.diid.vn',
    housekeeper: 'lan.le@songhan.diid.vn',
  },
  b: {
    owner: 'mai.tran@annhien.diid.vn',
    manager: 'phuc.vo@annhien.diid.vn',
    receptionist: 'yen.nguyen@annhien.diid.vn',
    housekeeper: 'anh.dang@annhien.diid.vn',
  },
} as const;

/**
 * Gives every call of a fixture HTTP client a deadline and a name. The signal travels through the client's own
 * request option, so the shared client is untouched; a stalled call rejects as "fixture POST /path exceeded 15s"
 * instead of surfacing as the client's anonymous network error minutes later.
 */
export function boundedHttpClient(client: HttpClient, deadlineMs: number = fixtureDeadlines.api): HttpClient {
  const send = <T>(
    path: string,
    init: HttpRequestOptions | undefined,
    call: (init: HttpRequestOptions) => Promise<ApiResult<T>>,
  ) =>
    bounded(
      `fixture ${(init?.method ?? 'GET').toUpperCase()} ${path.split('?')[0]}`,
      deadlineMs,
      (signal) => call({ ...init, signal }),
      init?.signal ?? undefined,
    );
  return {
    request: (path, schema, init) => send(path, init, (bound) => client.request(path, schema, bound)),
    requestVoid: (path, init) => send(path, init, (bound) => client.requestVoid(path, bound)),
    requestBlob: (path, init) => send(path, init, (bound) => client.requestBlob(path, bound)),
  };
}
export function runtime(scope: 'a' | 'b' = 'a', apiDeadlineMs: number = fixtureDeadlines.api) {
  const accommodationId = `dev-hotel-${scope}`;
  const sessionStore = createSessionStore();
  const queryClient = createQueryClient();
  const client = boundedHttpClient(
    createHttpClient({
      baseUrl: required('FE_HEADLESS_LIVE_URL'),
      // This headless fixture parses English mail; device tests cover all UI locales.
      getLanguage: () => 'en',
      getHeaders: (): Record<string, string> => {
        const session = sessionStore.getState().session;
        return session ? { Authorization: `${session.tokenType} ${session.accessToken}` } : {};
      },
    }),
    apiDeadlineMs,
  );
  const dependencies = { client, sessionStore, queryClient };
  const signIn = createSignIn(dependencies);
  const signOut = createSignOut(dependencies);
  return {
    ...dependencies,
    signIn,
    async login(actor: 'owner' | 'manager' | 'housekeeper' | 'receptionist') {
      await signInWithMailOtp(
        signIn,
        actor === 'owner'
          ? { type: 'OWNER', email: fixtureEmails[scope].owner, password: fixturePassword }
          : { type: 'STAFF', email: fixtureEmails[scope][actor], password: fixturePassword },
      );
      if (actor === 'housekeeper' || actor === 'receptionist') {
        const sessionScope = String(sessionStore.getState().scopeId);
        const duty = await queryClient.fetchQuery(
          myWorkShiftQueryOptions(client, sessionScope, accommodationId, sessionStore.now),
        );
        if (!duty.shift)
          await mutate(
            queryClient,
            startWorkShiftMutationOptions({
              client,
              queryClient,
              accommodationId,
              sessionScope,
              getSessionScope: () => (sessionStore.getState().session ? String(sessionStore.getState().scopeId) : null),
              now: sessionStore.now,
            }),
            { durationHours: 4 },
          );
      }
    },
    dependencies() {
      const sessionScope = String(sessionStore.getState().scopeId);
      return {
        client,
        queryClient,
        accommodationId,
        sessionScope,
        getScope: () => (sessionStore.getState().session ? String(sessionStore.getState().scopeId) : null),
      };
    },
    async dispose() {
      if (sessionStore.getState().credentialKind === 'human') await signOut.signOut();
      else sessionStore.getState().clear();
      signIn.dispose();
      queryClient.clear();
    },
  };
}
export type LiveRuntime = ReturnType<typeof runtime>;
/** Runs one named step of a live test. */
export type FixtureStep = <T>(name: string, run: () => Promise<T>) => Promise<T>;
const unlogged: FixtureStep = (_name, run) => run();
/**
 * Timestamped lines before and after each step. When a run stalls, the last line without an "ok" names the step it
 * stalled in; the step's own error (see `bounded`) says which call.
 */
export function loggedSteps(prefix: string): FixtureStep {
  return async (name, run) => {
    const began = Date.now();
    console.info(`${new Date(began).toISOString()} ${prefix}: ${name} ...`);
    try {
      const result = await run();
      console.info(`${new Date().toISOString()} ${prefix}: ${name} ok (${Date.now() - began} ms)`);
      return result;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.info(`${new Date().toISOString()} ${prefix}: ${name} FAILED after ${Date.now() - began} ms: ${reason}`);
      throw error;
    }
  };
}
/**
 * A checked-in stay of the test's own on hotel A, made the way the desk makes one: a fresh READY room, a walk-in
 * booking and its check-in. The dev seed is catalog only, so live tests never borrow a seeded stay.
 */
export async function inHouseStay(
  desk: LiveRuntime,
  roomCode: string,
  guestName: string,
  step: FixtureStep = unlogged,
) {
  const room = await step('room creation', () =>
    createConfigureRoom(desk.dependencies()).create({
      code: roomCode,
      name: null,
      roomTypeId: 'dev-room-type-a',
      floorId: 'dev-floor-a',
      roomStatusId: 'dev-room-status-a',
    }),
  );
  const booking = await step('walk-in booking', () =>
    mutate(desk.queryClient, createWalkInMutationOptions(desk.dependencies()), {
      booker: { fullName: guestName },
      rooms: [{ roomId: room.id }],
      checkOut: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    }),
  );
  const { guestCredential, booking: checkedIn } = await step('check-in', () =>
    mutate(desk.queryClient, checkInStayMutationOptions(desk.dependencies()), {
      bookingId: booking.id,
      bookingRoomId: booking.rooms[0]!.id,
      // The fixture runs at any hour: settle a B34 early check-in surcharge up front rather than answer its 409.
      applyEarlySurcharge: true,
      people: [
        {
          fullName: guestName,
          dateOfBirth: '1990-01-02',
          ageGroup: 'ADULT',
          nationality: 'VN',
          // A CCCD of its own (Đà Nẵng, male born 1990): one person is never in house twice.
          documentNumber: `048090${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`,
          address: '12 Trần Phú, Hải Châu, Đà Nẵng',
        },
      ],
    }),
  );
  const reservationId = checkedIn.rooms[0]?.reservationId;
  if (!reservationId) throw new Error('The checked-in room has no stay');
  return { roomId: room.id, bookingId: booking.id, reservationId, guestCredential };
}
function disposableDatabase() {
  const database = required('FE_HEADLESS_DB_CONTAINER');
  if (!/^stayflow-fe-db-[a-f0-9]{12}$/.test(database)) throw new Error('Not a disposable verification database');
  return database;
}
/** Reads one JSON value from the disposable database. Verification only reads here; business state changes go through the API. */
export function readDatabaseJson(sql: string, variables: Record<string, string> = {}): unknown {
  const result = boundedProcess(
    'fixture psql query',
    fixtureDeadlines.database,
    'docker',
    [
      'exec',
      '-i',
      disposableDatabase(),
      'psql',
      '-U',
      'headless',
      '-d',
      'headless',
      '-v',
      'ON_ERROR_STOP=1',
      '-At',
      ...Object.entries(variables).flatMap(([name, value]) => ['-v', `${name}=${value}`]),
    ],
    { input: sql, encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error('Unable to read the disposable verification database');
  return JSON.parse(result.stdout);
}
/**
 * Fixture time arrangement only: moves sign-in, recovery and action challenges past the resend cooldown so repeated
 * fixture logins and proofs do not wait 60 seconds. A separate assertion covers the real cooldown.
 * Never change proof digest/code/consumption or a business result to make commands pass.
 */
function arrangeChallengeCooldown() {
  const result = boundedProcess(
    'fixture psql challenge cooldown',
    fixtureDeadlines.database,
    'docker',
    ['exec', '-i', disposableDatabase(), 'psql', '-U', 'headless', '-d', 'headless', '-v', 'ON_ERROR_STOP=1'],
    {
      input:
        "UPDATE auth_challenges SET created_at=created_at-INTERVAL '61 seconds', resend_available_at=resend_available_at-INTERVAL '61 seconds' WHERE purpose IN ('ACTION_VERIFICATION','EMAIL_VERIFICATION','PASSWORD_RESET') AND resend_available_at > CURRENT_TIMESTAMP;",
      encoding: 'utf8',
      stdio: ['pipe', 'ignore', 'ignore'],
    },
  );
  if (result.status !== 0) throw new Error('Unable to arrange disposable challenge timestamps');
}
async function discard(response: Response) {
  await response.body?.cancel();
}
/** One bounded call to the local Mailpit sink; the response is read inside the deadline, and an HTTP error is a failure. */
function mailpit<T>(label: string, path: string, init: RequestInit, read: (response: Response) => Promise<T>) {
  return bounded(`fixture mailpit ${label}`, fixtureDeadlines.mail, async (signal) => {
    const response = await fetch(`${required('FE_HEADLESS_MAIL_URL')}${path}`, { ...init, signal });
    if (!response.ok) {
      await discard(response);
      throw new Error(`HTTP ${response.status}`);
    }
    return read(response);
  });
}
const mailList = z.object({
  messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) })),
});
async function listMail() {
  return mailpit('list', '/api/v1/messages', {}, async (response) => mailList.parse(await response.json()).messages);
}
/** Local mail sink only. Returns a code without logging email bodies or credentials. */
export async function clearMail() {
  arrangeChallengeCooldown();
  await mailpit('clear', '/api/v1/messages', { method: 'DELETE' }, discard);
}
/** Removes only one recipient's mail, so a fixture login cannot discard another actor's pending code. */
export async function clearMailFor(recipient: string) {
  arrangeChallengeCooldown();
  const ids = (await listMail())
    .filter((item) => item.To.some((to) => to.Address === recipient))
    .map((item) => item.ID);
  if (!ids.length) return;
  await mailpit(
    'delete',
    '/api/v1/messages',
    { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ IDs: ids }) },
    discard,
  );
}
/** Every account type signs in with password, then the emailed code; the result says whether a shift is needed. */
export async function signInWithMailOtp(
  signIn: Pick<SignIn, 'requestEmailOtp' | 'verifyEmailOtp'>,
  input: RequestEmailOtpInput,
) {
  await clearMailFor(input.email);
  await signIn.requestEmailOtp(input);
  return signIn.verifyEmailOtp(await mailCode(input.email));
}
export async function mailCode(recipient: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const message = (await listMail()).find((item) => item.To.some((to) => to.Address === recipient));
    if (message) {
      const body = await mailpit('message', `/api/v1/message/${encodeURIComponent(message.ID)}`, {}, async (response) =>
        z.object({ Text: z.string() }).parse(await response.json()),
      );
      // Headless runtimes request English mail; browser journeys use the Vietnamese UI language. The code has its own line.
      const code = body.Text.match(/^(?:Verification code|Mã xác minh): ([0-9]{6})\r?$/m)?.[1];
      if (code) return code;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error('No six-digit code delivered to the disposable mail sink');
}
/**
 * Start-of-test gate: the three services a live test depends on each answer a cheap request within seconds. A
 * service that does not is named here, before the test spends its 120 s on a step that can never finish.
 */
export async function assertFixtureAlive(probeMs: number = fixtureDeadlines.probe) {
  const probe = (component: string, check: (signal: AbortSignal) => Promise<void>) =>
    bounded(`fixture liveness: ${component}`, probeMs, check);
  const reach = async (url: string, signal: AbortSignal, accepted: readonly number[]) => {
    const response = await fetch(url, { signal });
    await discard(response);
    if (!accepted.includes(response.status)) throw new Error(`HTTP ${response.status}`);
  };
  const outcomes = await Promise.allSettled([
    // An unauthenticated sign-in check: the backend answers 401 (or 200) once Spring and its pool are serving.
    probe('backend', (signal) =>
      reach(`${required('FE_HEADLESS_LIVE_URL')}/api/authentication/me`, signal, [200, 401]),
    ),
    probe('mailpit', (signal) => reach(`${required('FE_HEADLESS_MAIL_URL')}/api/v1/info`, signal, [200])),
    probe('database', async () => {
      const result = boundedProcess(
        'fixture liveness: database',
        probeMs,
        'docker',
        ['exec', disposableDatabase(), 'pg_isready', '-U', 'headless', '-d', 'headless'],
        { encoding: 'utf8', stdio: ['ignore', 'ignore', 'ignore'] },
      );
      if (result.status !== 0) throw new Error(`pg_isready exit status ${result.status}`);
    }),
  ]);
  const failures = outcomes.flatMap((outcome) =>
    outcome.status === 'rejected'
      ? [outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)]
      : [],
  );
  if (failures.length) throw new Error(`Live fixture is not healthy: ${failures.join('; ')}`);
}

/** Set only a disposable seed account through the public recovery flow, including its real emailed OTP. */
export async function resetFixturePassword(input: RequestPasswordResetInput, password: string) {
  const recovery = createRecoverPassword({
    client: boundedHttpClient(createHttpClient({ baseUrl: required('FE_HEADLESS_LIVE_URL'), getLanguage: () => 'en' })),
    sessionStore: createSessionStore(),
  });
  try {
    await clearMailFor(input.email);
    await recovery.requestReset(input);
    await recovery.resetPassword({ code: await mailCode(input.email), password });
    await clearMailFor(input.email);
  } finally {
    recovery.dispose();
  }
}
