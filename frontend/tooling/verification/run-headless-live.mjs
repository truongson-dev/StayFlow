// Disposable integration environment. Uses only already-installed Docker images/JDK.
// Never reads project .env, retained databases, Firebase credentials, or production providers.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startSocketRelay } from './socket-relay.mjs';
import { spawnHost } from './server-host.mjs';
import { cleanupAll } from './cleanup.mjs';
import { startDiflowSink } from './diflow-sink.mjs';
import { registerDevFixture } from './dev-instance.mjs';
import { startUploadGateway } from './mobile/upload-gateway.mjs';
import { pwaFixtureConfiguration } from './pwa-fixture-origin.mjs';
import { collectFixtureEvidence, redact } from './fixture-evidence.mjs';
import { claimHeadlessServicePorts, namespaceServiceArguments } from './headless-service-ports.mjs';

const devFixture = registerDevFixture();
const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const backend = resolve(frontend, '../backend');
const temporary = await mkdtemp(resolve(tmpdir(), 'stayflow-headless-live-'));
const suffix = randomBytes(6).toString('hex');
const containers = [];
const volumes = [];
const fixtureImages = JSON.parse(await readFile(resolve(frontend, 'tooling/ci/config.json'), 'utf8'));
const namespace = process.env.FE_DOCKER_NAMESPACE;
// Guard rails for the disposable backend's JDBC connections only; production and application config are untouched.
// A query or lock wait that never ends then fails with a named PostgreSQL error in backend.log, and a dead
// connection frees its request thread, instead of every later request queueing behind it until the test times out.
// Ordered so the server answers first: lock wait 10 s < statement 12 s < the fixture's 15 s HTTP deadline <
// socket read 20 s (a backstop for an unresponsive server). Fixture queries, Flyway included, take milliseconds.
const databaseGuards = [
  'socketTimeout=20',
  `options=${encodeURIComponent('-c lock_timeout=10000 -c statement_timeout=12000')}`,
].join('&');
let application;
let diflow;
let gateway;
let pwaRelay;
let backendHost;
let tests;
let servicePorts;
const log = createWriteStream(resolve(temporary, 'backend.log'));
// A failed run copies its backend evidence here before `temporary` is deleted: frontend/test-results/ci/ is the
// tree the CI artifact uploads and the remote runner unpacks. One directory per fixture, as a job may run several.
const evidenceDirectory = resolve(frontend, 'test-results/ci/fixture-evidence', suffix);
const secrets = new Set();
let jcmd = 'jcmd';
let failed = false;
let testStatus;
function command(program, args, options = {}) {
  const result = spawnSync(program, args, { encoding: 'utf8', timeout: 30_000, ...options });
  if (result.status !== 0) throw new Error(`${program} failed (${result.status}); verify installed prerequisites`);
  return result.stdout.trim();
}
async function waitUntil(check, description, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (terminating) throw new Error('Fixture run was stopped.');
    if (await check()) return;
    if (backendHost?.stopped) {
      await backendHost.stop();
      throw backendHost.failure('Disposable backend stopped during startup');
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`Timed out waiting for ${description}`);
}
function startContainer(name, args) {
  if (terminating) throw new Error('Fixture run was stopped.');
  if (namespace) {
    // Sibling services share only this job's network namespace, never the host network.
    args = args.filter((arg, index) => arg !== '-p' && args[index - 1] !== '-p');
    args.unshift(
      '--network',
      `container:${namespace}`,
      '--label',
      `io.stayflow.ci.owner=${namespace}`,
      '--label',
      'io.stayflow.ci.component=frontend',
    );
  }
  containers.push(name);
  command('docker', [
    'run',
    '--detach',
    '--pull',
    'never',
    '--name',
    name,
    '--label',
    `io.stayflow.ci.fixture=${suffix}`,
    ...devFixture.labels,
    ...args,
  ]);
}
function mappedPort(name, port) {
  if (namespace) return port;
  return Number(
    command('docker', ['port', name, String(port)])
      .split(':')
      .at(-1),
  );
}
async function stop(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  await Promise.race([new Promise((done) => child.once('exit', done)), new Promise((done) => setTimeout(done, 5000))]);
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    /* group already exited */
  }
}
let terminating = false;
async function keepEvidence() {
  // Before anything is stopped: the thread dump needs the backend alive and docker logs need the containers.
  try {
    await collectFixtureEvidence({
      directory: evidenceDirectory,
      backendLog: resolve(temporary, 'backend.log'),
      containers: containers.filter((name) => /^stayflow-fe-(?:db|mail)-/.test(name)),
      backendPid: application?.pid,
      backendAlive: Boolean(application) && application.exitCode === null && application.signalCode === null,
      jcmd,
      secrets: [...secrets],
      facts: {
        fixture: suffix,
        'tests exit status': testStatus ?? 'not finished',
        'backend exit code': application?.exitCode ?? 'running',
      },
    });
    console.error(`Backend evidence (redacted) kept in test-results/ci/fixture-evidence/${suffix}`);
  } catch {
    console.error('Backend evidence could not be kept.');
  }
}
let cleanupPromise;
function cleanup() {
  terminating = true;
  const stoppedContainers = new Set();
  return (cleanupPromise ??= cleanupAll(
    () => failed && keepEvidence(),
    () => stop(tests),
    () => gateway?.close(),
    () => pwaRelay?.close(),
    () => backendHost?.stop(),
    () => diflow?.close(),
    ...containers.toReversed().map((name) => () => {
      const label = spawnSync(
        'docker',
        ['inspect', '--format', '{{index .Config.Labels "io.stayflow.ci.fixture"}}', name],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 },
      );
      if (label.status !== 0) {
        // docker run can fail before creating the registered name. Distinguish that
        // from a daemon/inspect failure before releasing the corresponding claims.
        const remaining = command('docker', [
          'container',
          'ls',
          '--all',
          '--filter',
          `name=^/${name}$`,
          '--format',
          '{{.ID}}',
        ]);
        if (!remaining) {
          stoppedContainers.add(name);
          return;
        }
      }
      if (label.status !== 0 || label.stdout.trim() !== suffix)
        throw new Error('Could not verify owned fixture container during cleanup');
      command('docker', ['rm', '--force', '--volumes', name]);
      stoppedContainers.add(name);
    }),
    () => {
      if (containers.some((name) => !stoppedContainers.has(name)))
        throw new Error('Retaining service claims because fixture container cleanup failed');
      return servicePorts?.close();
    },
    ...volumes.map((volume) => () => command('docker', ['volume', 'rm', volume])),
    () => new Promise((done) => log.end(done)),
    () => rm(temporary, { recursive: true, force: true }),
    () => devFixture.close(),
  ));
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    failed = true;
    void cleanup().then(() => process.exit(130));
  });
let status = 1;
try {
  const jar = resolve(backend, 'target/stayflow-0.1.17.jar');
  await access(jar).catch(() => {
    throw new Error('Build the current backend JAR with Maven before running live verification.');
  });
  const java = process.env.JAVA_HOME ? resolve(process.env.JAVA_HOME, 'bin/java') : 'java';
  jcmd = process.env.JAVA_HOME ? resolve(process.env.JAVA_HOME, 'bin/jcmd') : 'jcmd';
  command(java, ['-version']);
  const database = `stayflow-fe-db-${suffix}`;
  const mail = `stayflow-fe-mail-${suffix}`;
  const voice = `stayflow-fe-voice-${suffix}`;
  const password = randomBytes(24).toString('hex');
  const voiceKey = `headless-${suffix}`;
  const voiceSecret = randomBytes(32).toString('hex');
  const volumeArgs = [];
  {
    const volume = `${database}-data`;
    command('docker', [
      'volume',
      'create',
      '--label',
      `io.stayflow.ci.owner=${namespace ?? 'local'}`,
      ...devFixture.labels,
      '--label',
      'io.stayflow.ci.kind=postgres',
      '--label',
      'io.stayflow.ci.component=frontend',
      volume,
    ]);
    volumes.push(volume);
    volumeArgs.push('--mount', `type=volume,source=${volume},target=/var/lib/postgresql/data`);
  }
  servicePorts = namespace
    ? await claimHeadlessServicePorts({
        names: ['postgres', 'smtp', 'mailHttp', 'livekitHttp', 'livekitTcp', 'livekitUdp'],
      })
    : null;
  const ports = servicePorts?.ports ?? { postgres: 5432, smtp: 1025, mailHttp: 8025, livekitHttp: 7880 };
  const serviceArgs = namespace ? namespaceServiceArguments(ports) : { postgres: [], mail: [], voice: [] };
  startContainer(database, [
    ...volumeArgs,
    '--memory',
    '256m',
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_DB=headless',
    '-e',
    'POSTGRES_USER=headless',
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    // docker exec psql/pg_isready consumers inherit this port as well.
    ...(namespace ? ['-e', `PGPORT=${ports.postgres}`] : []),
    fixtureImages.postgresImage,
    // CI fixtures are rebuilt and discarded for every job.
    ...serviceArgs.postgres,
  ]);
  startContainer(mail, [
    '--memory',
    '96m',
    '-p',
    '127.0.0.1::1025',
    '-p',
    '127.0.0.1::8025',
    fixtureImages.mailpitImage,
    ...serviceArgs.mail,
  ]);
  await waitUntil(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${mappedPort(mail, ports.mailHttp)}/api/v1/info`, {
        signal: globalThis.AbortSignal.timeout(5000),
      });
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  }, 'disposable mail sink');
  startContainer(voice, [
    '--memory',
    '192m',
    '-p',
    '127.0.0.1::7880',
    fixtureImages.livekitImage,
    '--dev',
    '--bind',
    namespace ? '127.0.0.1' : '0.0.0.0',
    ...serviceArgs.voice,
    '--keys',
    `${voiceKey}: ${voiceSecret}`,
  ]);
  await waitUntil(
    () =>
      spawnSync('docker', ['exec', database, 'pg_isready', '-p', String(ports.postgres), '-U', 'headless'], {
        stdio: 'ignore',
      }).status === 0,
    'disposable PostgreSQL',
  );
  diflow = await startDiflowSink();
  const diflowToken = randomBytes(24).toString('hex');
  const requestedPort = Number(process.env.FE_HEADLESS_PORT || 0);
  if (
    !Number.isInteger(requestedPort) ||
    requestedPort < 0 ||
    requestedPort > 65535 ||
    (requestedPort > 0 && requestedPort < 1024)
  )
    throw new Error('Invalid fixture port');
  let backendOrigin;
  gateway = await startUploadGateway(requestedPort, () => backendOrigin, process.argv[2] === '--mobile' ? 6000 : 0);
  const port = gateway.port;
  const baseUrl = `http://127.0.0.1:${port}`;
  pwaRelay = await startSocketRelay();
  const pwaFixture = pwaFixtureConfiguration(pwaRelay.port, fixtureImages.basePaths.pwa);
  // Pass toolchain location only; ambient Spring/provider settings must not enter this fixture.
  const environment = Object.fromEntries(
    ['PATH', 'HOME', 'JAVA_HOME', 'LANG', 'LC_ALL'].flatMap((name) =>
      process.env[name] === undefined ? [] : [[name, process.env[name]]],
    ),
  );
  Object.assign(environment, {
    AUTHENTICATION_ACCESS_KEY: randomBytes(32).toString('base64'),
    RESERVATION_GUEST_ACCESS_KEY: randomBytes(32).toString('base64'),
    GUEST_DATA_PROTECTION_KEY_ID: 'fixture-v1',
    GUEST_DATA_PROTECTION_KEY: randomBytes(32).toString('base64'),
    GUEST_IDENTITY_HASH_KEY: randomBytes(32).toString('base64'),
    RESERVATION_GUEST_APP_URL: pwaFixture.appUrl,
    AUTHENTICATION_GUEST_DEVICE_ORIGIN: pwaFixture.origin,
    SUPPORT_CONSOLE_URL: `http://127.0.0.1${fixtureImages.basePaths.console}`,
    SUPPORT_ADMIN_CONSOLE_URL: `http://127.0.0.1${fixtureImages.basePaths.console}`,
    // The fixture has no edge proxy, so Admin is reachable like every other role (the backend allows this outside production).
    ADMIN_NETWORK_ENFORCED: 'false',
    SUPPORT_MAIL_LOGO_URL: `http://127.0.0.1:${port}/api/support/mail/stayflow-logo.png`,
    AUTHENTICATION_MAIL_LOGO_URL: `http://127.0.0.1:${port}/api/authentication/mail/stayflow-logo.png`,
    STAYFLOW_WEBSITE_URL: 'http://127.0.0.1/',
    AUTHENTICATION_SECRET_PEPPER: randomBytes(32).toString('base64'),
    SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${mappedPort(database, ports.postgres)}/headless?${databaseGuards}`,
    SPRING_DATASOURCE_USERNAME: 'headless',
    SPRING_DATASOURCE_PASSWORD: password,
    // FE_REMOTE_CACHE marks the test-server lease; srv keeps the small fixture JVM.
    JAVA_TOOL_OPTIONS: process.env.FE_REMOTE_CACHE
      ? '-Xmx2g -XX:ActiveProcessorCount=4'
      : '-Xmx512m -XX:ActiveProcessorCount=2',
    LIVEKIT_URL: `ws://127.0.0.1:${mappedPort(voice, ports.livekitHttp)}`,
    LIVEKIT_API_KEY: voiceKey,
    LIVEKIT_API_SECRET: voiceSecret,
    FCM_ENABLED: 'false',
    FCM_CREDENTIALS: '',
    DIFLOW_ENABLED: 'true',
    DIFLOW_BASE_URL: diflow.url,
    DIFLOW_ACCESS_TOKEN: diflowToken,
  });
  for (const [name, value] of Object.entries(environment))
    if (/(?:KEY|SECRET|PEPPER|PASSWORD|TOKEN)$/.test(name)) secrets.add(value);
  backendHost = spawnHost(
    java,
    [
      '-jar',
      jar,
      '--server.port=0',
      '--server.address=127.0.0.1',
      // Fixtures run side by side on shared CI hosts: the readiness port must not be the fixed production 8081.
      '--management.server.port=0',
      '--management.server.address=127.0.0.1',
      '--spring.config.additional-location=optional:file:/nonexistent-headless-config/',
      '--spring.mail.host=127.0.0.1',
      `--spring.mail.port=${mappedPort(mail, ports.smtp)}`,
      '--spring.mail.properties.mail.smtp.starttls.enable=false',
      '--spring.mail.properties.mail.smtp.starttls.required=false',
      '--task.deadlines.enabled=false',
      '--staff.work-shift.expiry-enabled=false',
      '--communication.runtime.scheduling-enabled=false',
      '--notification.runtime.scheduling-enabled=false',
      `--task.media.root=${temporary}/task-media`,
      `--communication.media.root=${temporary}/chat-media`,
    ],
    {
      cwd: temporary,
      env: environment,
      onOutput: (output) => {
        // Spring Boot 4.0.8 TomcatWebServer logs getLocalPort(), including for server.port=0.
        const match = output.match(/Tomcat started on port (\d+) \(http\)/);
        if (match) backendOrigin = `http://127.0.0.1:${match[1]}`;
      },
    },
  );
  application = backendHost.child;
  devFixture.child(application);
  application.stdout.pipe(log);
  application.stderr.pipe(log);
  // A fresh Spring/Flyway boot competes with app compilers on shared CI workers.
  // Bound both the whole startup and each probe; an exited JVM still fails immediately.
  await waitUntil(
    async () => {
      if (!backendOrigin) return false;
      try {
        return (
          (await fetch(`${baseUrl}/api/authentication/me`, { signal: globalThis.AbortSignal.timeout(2000) })).status ===
          401
        );
      } catch {
        return false;
      }
    },
    'unmodified backend',
    180_000,
  );
  command('docker', ['exec', '-i', database, 'psql', '-U', 'headless', '-d', 'headless', '-v', 'ON_ERROR_STOP=1'], {
    input: await readFile(resolve(backend, 'src/main/resources/db/seeds/V0_1_17__seed_dev_test_data.sql'), 'utf8'),
  });
  console.info(
    'Disposable backend ready. Local mail sink and LiveKit control API; no media/device/FCM delivery claim.',
  );
  const ci = process.argv[2] === '--ci';
  const mobile = process.argv[2] === '--mobile';
  const service = process.argv[2] === '--service';
  tests = spawn(
    ci || mobile || service ? process.execPath : 'pnpm',
    service
      ? ['tooling/ci/run-tests.mjs', process.argv[3]]
      : mobile
        ? ['tooling/verification/mobile/run-waydroid.mjs']
        : ci
          ? ['tooling/ci/e2e-suites.mjs']
          : [
              'exec',
              'vitest',
              'run',
              '--fileParallelism=false',
              ...(process.argv.slice(2).length
                ? process.argv.slice(2)
                : [
                    'tooling/verification/auth-live.test.ts',
                    'tooling/verification/headless-live.test.ts',
                    'tooling/verification/analytic-outbox-live.test.ts',
                  ]),
            ],
    {
      cwd: frontend,
      detached: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        FE_AUTH_TEST_URL: baseUrl,
        FE_HEADLESS_LIVE_URL: baseUrl,
        FE_HEADLESS_DB_CONTAINER: database,
        FE_HEADLESS_DIFLOW_URL: diflow.url,
        FE_HEADLESS_DIFLOW_TOKEN: diflowToken,
        FE_HEADLESS_MAIL_URL: `http://127.0.0.1:${mappedPort(mail, ports.mailHttp)}`,
        FE_HEADLESS_PWA_GATEWAY_PORT: pwaFixture.gatewayPort,
        FE_HEADLESS_PWA_GATEWAY_SOCKET: pwaRelay.path,
        FE_AUTH_OWNER_EMAIL: 'tung.nguyen@songhan.diid.vn',
        FE_AUTH_OWNER_PASSWORD: 'DevStaff-2026!',
        FE_AUTH_STAFF_EMAIL: 'thu.tran@songhan.diid.vn',
        FE_AUTH_STAFF_PASSWORD: 'DevStaff-2026!',
        FE_AUTH_ACCOMMODATION_ID: 'dev-hotel-a',
      },
    },
  );
  devFixture.child(tests);
  status = await new Promise((done) => tests.once('exit', (code) => done(code ?? 1)));
  testStatus = status;
  failed ||= status !== 0;
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? redact(error.message, [...secrets]) : 'Disposable verification failed');
  const startupLog = await readFile(resolve(temporary, 'backend.log'), 'utf8').catch(() => '');
  const failureTypes = [...new Set(startupLog.match(/\b[\w.]+(?:Exception|Error)\b/g) ?? [])];
  if (failureTypes.length) console.error(`Startup failure classes: ${failureTypes.join(', ')}`);
  console.error('Backend logs are intentionally not printed: they can contain session/proof material.');
} finally {
  await cleanup();
}
process.exitCode = status;
