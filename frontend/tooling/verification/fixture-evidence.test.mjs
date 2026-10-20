import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { collectFixtureEvidence, redact, tail } from './fixture-evidence.mjs';

const directories = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true });
});
async function scratch() {
  const directory = await mkdtemp(resolve(tmpdir(), 'fixture-evidence-'));
  directories.push(directory);
  return directory;
}

it('redacts credentials, session material and the run own secrets but keeps the diagnosis', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.c2lnbmF0dXJl';
  const line = [
    `2026-10-29 INFO Authorization: Bearer abc123def456 for ${jwt}`,
    'WARN request failed: password=hunter2hunter2 refreshToken="fixture-refresh-value" status=500',
    'Verification code: 482913',
    'GET /guest?token=guesttoken1234&room=7 HTTP/1.1',
    'database pepper s3cretFixtureValue leaked',
    'ERROR canceling statement due to lock timeout at BillingFolioRepository.lock',
  ].join('\n');
  const result = redact(line, ['s3cretFixtureValue']);
  for (const leaked of [
    'abc123def456',
    jwt,
    'hunter2hunter2',
    'fixture-refresh-value',
    '482913',
    'guesttoken1234',
    's3cretFixtureValue',
  ])
    expect(result).not.toContain(leaked);
  expect(result).toContain('canceling statement due to lock timeout at BillingFolioRepository.lock');
  expect(result).toContain('status=500');
  expect(result).toContain('room=7');
});

it('keeps only the tail of a long log', () => {
  const log = Array.from({ length: 5000 }, (_, index) => `line ${index}`).join('\n');
  const kept = tail(log, 100).split('\n');
  expect(kept).toHaveLength(100);
  expect(kept.at(-1)).toBe('line 4999');
  expect(tail('x'.repeat(2 * 1024 * 1024), 10).length).toBeLessThanOrEqual(512 * 1024);
});

it('copies a redacted backend log tail and says why the thread dump is missing when the backend is gone', async () => {
  const source = await scratch();
  const target = resolve(await scratch(), 'out');
  await writeFile(resolve(source, 'backend.log'), 'old line\nAuthorization: Bearer topsecrettoken1\nfinal line\n');
  const written = await collectFixtureEvidence({
    directory: target,
    backendLog: resolve(source, 'backend.log'),
    containers: [],
    backendPid: 123,
    backendAlive: false,
    jcmd: 'jcmd',
    facts: { 'tests exit status': 1 },
  });
  expect(written).toEqual(['backend.log.tail']);
  const log = await readFile(resolve(target, 'backend.log.tail'), 'utf8');
  expect(log).toContain('final line');
  expect(log).not.toContain('topsecrettoken1');
  const summary = await readFile(resolve(target, 'summary.txt'), 'utf8');
  expect(summary).toContain('tests exit status: 1');
  expect(summary).toContain('backend-threads.txt: not collected (backend process is not running)');
  expect((await readdir(target)).sort()).toEqual(['backend.log.tail', 'summary.txt']);
});

async function script(directory, name, body) {
  const path = resolve(directory, name);
  await writeFile(path, `#!/bin/sh\n${body}\n`);
  await chmod(path, 0o755);
  return path;
}

it('collects container logs and a live thread dump through docker and jcmd, redacted', async () => {
  const tools = await scratch();
  const target = resolve(await scratch(), 'out');
  const written = await collectFixtureEvidence({
    directory: target,
    backendLog: resolve(tools, 'absent.log'),
    containers: ['stayflow-fe-db-aaaaaaaaaaaa', 'stayflow-fe-mail-aaaaaaaaaaaa'],
    backendPid: 4242,
    backendAlive: true,
    // The fake tools echo their arguments, so the test sees exactly what was asked of docker and jcmd.
    docker: await script(tools, 'docker', 'echo "docker $* password=dbpassword1"'),
    jcmd: await script(tools, 'jcmd', 'echo "jcmd $*"; echo \'"http-nio-exec-1" waiting on <0x1> (a HikariPool)\''),
  });
  expect(written).toEqual([
    'docker-stayflow-fe-db-aaaaaaaaaaaa.log',
    'docker-stayflow-fe-mail-aaaaaaaaaaaa.log',
    'backend-threads.txt',
  ]);
  const db = await readFile(resolve(target, 'docker-stayflow-fe-db-aaaaaaaaaaaa.log'), 'utf8');
  expect(db).toContain('docker logs --tail 200 stayflow-fe-db-aaaaaaaaaaaa');
  expect(db).not.toContain('dbpassword1');
  const threads = await readFile(resolve(target, 'backend-threads.txt'), 'utf8');
  expect(threads).toContain('jcmd 4242 Thread.print');
  expect(threads).toContain('waiting on <0x1> (a HikariPool)');
  expect(await readFile(resolve(target, 'summary.txt'), 'utf8')).toContain('backend.log.tail: not collected');
});

it('records a tool that fails instead of failing the cleanup', async () => {
  const tools = await scratch();
  const target = resolve(await scratch(), 'out');
  const written = await collectFixtureEvidence({
    directory: target,
    backendLog: resolve(tools, 'absent.log'),
    containers: ['stayflow-fe-db-aaaaaaaaaaaa'],
    backendPid: 4242,
    backendAlive: true,
    docker: await script(tools, 'docker', 'exit 1'),
    jcmd: resolve(tools, 'no-such-jcmd'),
  });
  expect(written).toEqual([]);
  const summary = await readFile(resolve(target, 'summary.txt'), 'utf8');
  expect(summary).toContain('docker-stayflow-fe-db-aaaaaaaaaaaa.log: not collected (');
  expect(summary).toContain('backend-threads.txt: not collected (');
});
