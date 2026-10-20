// Start one watchdog for the owning job, including checks before E2E begins.
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { docker, owner, sweepOrphans } from './cleanup.mjs';

export async function ensureWatchdog(id) {
  const name = `stayflow-fixture-watch-${id.slice(0, 12)}`;
  const existing = docker(['ps', '-q', '--filter', `name=^/${name}$`, '--filter', `label=io.stayflow.ci.watchdog=${id}`]);
  if (existing) return;
  const job = JSON.parse(docker(['inspect', id]))[0];
  const watchdog = spawnSync(
    'docker',
    [
      'run',
      '--detach',
      '--rm',
      '--name',
      `stayflow-fixture-watch-${id.slice(0, 12)}`,
      '--label',
      `io.stayflow.ci.watchdog=${id}`,
      '--mount',
      `type=bind,source=${job.Mounts.find((mount) => mount.Destination === '/var/run/docker.sock')?.Source ?? '/run/user/20000/docker.sock'},target=/var/run/docker.sock`,
      '-e',
      `FIXTURE_OWNER=${id}`,
      '-e',
      `FIXTURE_JOB_NAME=${job.Name.slice(1)}`,
      job.Image,
      'node',
      '--input-type=module',
      '--eval',
      await readFile(new URL('./fixture-watchdog.mjs', import.meta.url), 'utf8'),
    ],
    { encoding: 'utf8' },
  );
  if (watchdog.status !== 0) throw new Error('Cannot start fixture cleanup watchdog');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  sweepOrphans();
  await ensureWatchdog(owner());
}
