// Sample host RAM throughout dependency installation and iOS checks, including cleanup.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clearInterval, setInterval } from 'node:timers';

if (process.platform !== 'darwin') throw new Error('iOS CI requires macOS');
const frontend = fileURLToPath(new URL('../../..', import.meta.url));
const reports = resolve(frontend, 'test-results/ios');
mkdirSync(reports, { recursive: true });
const timeline = resolve(reports, 'memory.jsonl');
rmSync(resolve(reports, 'memory-summary.json'), { force: true });
writeFileSync(timeline, '', { mode: 0o600 });
const samples = [];
const errors = [];
let phase = 'start';
let child;
let interrupted = false;

function read(command, args = []) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 5000 });
  if (result.status !== 0) throw new Error(`RAM sampling command failed: ${command}`);
  return result.stdout;
}

function sample() {
  try {
    const stats = read('vm_stat');
    const system = read('sysctl', ['hw.memsize', 'vm.swapusage', 'kern.memorystatus_vm_pressure_level']);
    function number(text, pattern) {
      const match = text.match(pattern);
      if (!match) throw new Error(`RAM sampling field missing: ${pattern}`);
      return Number(match[1]);
    }
    const pageSize = number(stats, /page size of (\d+) bytes/);
    const pages = (name) => number(stats, new RegExp(`^${name}:\\s+(\\d+)`, 'm')) * pageSize;
    const totalBytes = number(system, /hw.memsize:\s+(\d+)/);
    const freeBytes = pages('Pages free') + pages('Pages speculative');
    const swap = system.match(/used\s*=\s*([\d.]+)([KMG])/);
    if (!swap) throw new Error('RAM sampling swap usage is missing');
    const row = {
      time: new Date().toISOString(),
      phase,
      totalBytes,
      usedIncludingCacheBytes: totalBytes - freeBytes,
      freeBytes,
      fileBackedBytes: pages('File-backed pages'),
      anonymousBytes: pages('Anonymous pages'),
      wiredBytes: pages('Pages wired down'),
      compressedBytes: pages('Pages occupied by compressor'),
      swapUsedBytes: Number(swap[1]) * 1024 ** ('KMG'.indexOf(swap[2]) + 1),
      pressureLevel: number(system, /kern.memorystatus_vm_pressure_level:\s+(\d+)/),
    };
    samples.push(row);
    appendFileSync(timeline, `${JSON.stringify(row)}\n`);
  } catch (error) {
    errors.push({ time: new Date().toISOString(), phase, error: error.message });
    appendFileSync(timeline, `${JSON.stringify(errors.at(-1))}\n`);
  }
}

function cancel(signal) {
  interrupted = true;
  if (child?.pid) {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // The checked process has already exited.
    }
  }
}
process.on('SIGTERM', () => cancel('SIGTERM'));
process.on('SIGINT', () => cancel('SIGINT'));

async function check(name, script, args = []) {
  if (interrupted) throw new Error('iOS CI was interrupted');
  phase = name;
  sample();
  console.info(`iOS CI phase: ${phase}`);
  child = spawn(process.execPath, [script, ...args], {
    cwd: frontend,
    env: { ...process.env, APPS: '["mobile"]' },
    stdio: 'inherit',
    detached: true,
  });
  await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('exit', (code, signal) => {
      child = undefined;
      if (code === 0) done();
      else fail(new Error(`${name} failed (${code ?? signal})`));
    });
  });
  sample();
}

sample();
const timer = setInterval(sample, 5000);
try {
  await check('dependencies', 'tooling/ci/check.mjs', ['install']);
  if (!process.argv.includes('--native-only')) {
    await check('types', 'tooling/ci/check.mjs', ['types']);
    await check('unit', 'tooling/ci/check.mjs', ['unit']);
  }
  await check('native-build-and-ui', 'tooling/verification/mobile/run-ios.mjs');
} finally {
  clearInterval(timer);
  phase = 'finish';
  sample();
  const peak = (field) => Math.max(0, ...samples.map((row) => row[field]));
  const summary = {
    source: process.env.SOURCE_SHA ?? 'local-check',
    intervalSeconds: 5,
    scope: 'Whole Mac host; used memory includes reclaimable file cache',
    samples: samples.length,
    startedAt: samples[0]?.time,
    finishedAt: samples.at(-1)?.time,
    totalBytes: samples[0]?.totalBytes,
    peakUsedIncludingCacheBytes: peak('usedIncludingCacheBytes'),
    peakCompressedBytes: peak('compressedBytes'),
    initialSwapUsedBytes: samples[0]?.swapUsedBytes,
    peakSwapUsedBytes: peak('swapUsedBytes'),
    maximumPressureLevel: peak('pressureLevel'),
    errors,
  };
  writeFileSync(resolve(reports, 'memory-summary.json'), JSON.stringify(summary, null, 2), { mode: 0o600 });
  console.info(`Mac RAM evidence: ${JSON.stringify(summary)}`);
  if (errors.length || !samples.length) process.exitCode = 1;
}
