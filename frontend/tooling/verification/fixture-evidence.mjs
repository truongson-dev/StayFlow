// What a failed disposable-backend run leaves behind for the CI artifact (frontend/test-results/ci/**, the only
// tree the runner unpacks). The temporary directory holding backend.log is deleted at cleanup, so the useful part
// of it is copied out first. Every piece is best-effort and bounded: evidence must never hang or fail the cleanup.
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const BACKEND_LOG_LINES = 2000;
const CONTAINER_LOG_LINES = 200;
/** Each evidence file stays well below the runner's 3 GiB bundle limit, whatever a log contains. */
const MAX_FILE_BYTES = 512 * 1024;
const TOOL_TIMEOUT_MS = 15_000;

const REDACTED = '[redacted]';
const patterns = [
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, `$1 ${REDACTED}`],
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[redacted-jwt]'],
  [/((?:authorization|cookie|set-cookie)["']?\s*[:=]\s*)[^\r\n]+/gi, `$1${REDACTED}`],
  [
    /((?:access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|password|passwd|pepper|api[_-]?key|private[_-]?key|credential|otp|proof|signature)["']?\s*[:=]\s*["']?)[^\s"',;&})\]]+/gi,
    `$1${REDACTED}`,
  ],
  [/((?:verification code|mã xác minh)\s*[:=]?\s*)\d{4,8}/gi, `$1${REDACTED}`],
  [/([?&](?:token|code|otp|key|credential|signature|proof)=)[^\s&"']+/gi, `$1${REDACTED}`],
];

/**
 * Strips what a log can carry that must not reach an artifact: the run's own generated secrets (exact values), then
 * bearer/basic credentials, JWTs, authorization and cookie headers, token/password/OTP style assignments and
 * emailed verification codes. The patterns are deliberately broad: a log line that loses a harmless value is
 * cheaper than one that leaks a session.
 */
export function redact(text, secrets = []) {
  let result = text;
  for (const secret of secrets) if (secret && secret.length >= 8) result = result.split(secret).join(REDACTED);
  for (const [pattern, replacement] of patterns) result = result.replace(pattern, replacement);
  return result;
}

/** The last `lines` lines, and never more than MAX_FILE_BYTES. */
export function tail(text, lines) {
  const kept = text.split('\n').slice(-lines).join('\n');
  return kept.length > MAX_FILE_BYTES ? kept.slice(-MAX_FILE_BYTES) : kept;
}

function runTool(program, args) {
  const result = spawnSync(program, args, {
    encoding: 'utf8',
    timeout: TOOL_TIMEOUT_MS,
    killSignal: 'SIGKILL',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${program} ${result.error.code ?? 'failed'}`);
  if (result.status !== 0) throw new Error(`${program} exit status ${result.status}`);
  return `${result.stdout}${result.stderr}`;
}

/**
 * Copies the tail of the backend log, `docker logs --tail 200` of each given container and, while the backend is
 * still alive, a JVM thread dump into `directory`, redacted. Returns the names written.
 */
export async function collectFixtureEvidence({
  directory,
  backendLog,
  containers,
  backendPid,
  backendAlive,
  jcmd,
  docker = 'docker',
  secrets = [],
  facts = {},
}) {
  await mkdir(directory, { recursive: true });
  const written = [];
  const notes = [];
  async function keep(name, produce) {
    try {
      const text = await produce();
      await writeFile(resolve(directory, name), `${redact(text, secrets)}\n`);
      written.push(name);
    } catch (error) {
      notes.push(`${name}: not collected (${error instanceof Error ? error.message : 'unknown error'})`);
    }
  }
  await keep('backend.log.tail', async () => tail(await readFile(backendLog, 'utf8'), BACKEND_LOG_LINES));
  for (const container of containers)
    await keep(`docker-${container}.log`, () =>
      tail(runTool(docker, ['logs', '--tail', String(CONTAINER_LOG_LINES), container]), CONTAINER_LOG_LINES),
    );
  if (backendAlive && backendPid)
    await keep('backend-threads.txt', () => tail(runTool(jcmd, [String(backendPid), 'Thread.print']), 20_000));
  else notes.push('backend-threads.txt: not collected (backend process is not running)');
  await writeFile(
    resolve(directory, 'summary.txt'),
    [
      `collected at ${new Date().toISOString()}`,
      ...Object.entries(facts).map(([name, value]) => `${name}: ${value}`),
      `files: ${written.join(', ') || 'none'}`,
      ...notes,
      '',
    ].join('\n'),
  );
  return written;
}
