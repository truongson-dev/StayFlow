// Delete only fixtures owned by this job. Never prune Docker or package/compiler caches.
import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { fileURLToPath } from 'node:url';

const OWNER = 'io.stayflow.ci.owner';

export function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    const detail = result.error?.message || result.stderr?.trim() || `exit status ${result.status}`;
    throw new Error(`Docker ${args[0]} failed during fixture lifecycle: ${detail}`);
  }
  return result.stdout.trim();
}
export function owner() {
  return docker(['inspect', '--format', '{{.Id}}', process.env.FE_DOCKER_NAMESPACE || hostname()]);
}
// The owner label is set by `docker run`, never by an image build. Release images published
// before that rule still carry their build job's id, and every staging or production container
// started from them inherits it. A container is a fixture only if its owner differs from its image's.
function runtimeOwned(containers) {
  if (containers.length === 0) return [];
  // Another job may remove its own fixtures between the listing and this inspect.
  const args = ['inspect', '--type', 'container', '--format', `{{.Id}} {{.Image}} {{index .Config.Labels "${OWNER}"}}`];
  const result = spawnSync('docker', [...args, ...containers], { encoding: 'utf8' });
  const errors = (result.stderr ?? '')
    .split('\n')
    .filter((line) => line.trim() && !/No such (container|object)/i.test(line));
  if (result.error || (result.status !== 0 && (errors.length > 0 || !result.stderr))) {
    const detail = result.error?.message || errors.join('; ') || `exit status ${result.status}`;
    throw new Error(`Docker inspect failed during fixture lifecycle: ${detail}`);
  }
  return result.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' '))
    .filter(
      ([, image, id]) => docker(['image', 'inspect', '--format', `{{index .Config.Labels "${OWNER}"}}`, image]) !== id,
    )
    .map(([container, , id]) => ({ container, id }));
}
function listIds(args) {
  return docker(args).split(/\s+/).filter(Boolean);
}
export function removeFixtures(id, allComponents = false) {
  const ids = runtimeOwned(
    listIds([
      'ps',
      '-aq',
      '--filter',
      `label=${OWNER}=${id}`,
      ...(allComponents ? [] : ['--filter', 'label=io.stayflow.ci.component=frontend']),
    ]),
  );
  for (const { container } of ids) docker(['rm', '--force', '--volumes', container]);
  const volumes = listIds([
    'volume',
    'ls',
    '-q',
    '--filter',
    'dangling=true',
    '--filter',
    `label=${OWNER}=${id}`,
    '--filter',
    'label=io.stayflow.ci.kind=postgres',
    ...(allComponents ? [] : ['--filter', 'label=io.stayflow.ci.component=frontend']),
  ]);
  for (const volume of volumes) docker(['volume', 'rm', volume]);
}
export function sweepOrphans() {
  const live = new Set(listIds(['ps', '-q', '--no-trunc']));
  const owners = runtimeOwned(listIds(['ps', '-aq', '--filter', `label=${OWNER}`])).map(({ id }) => id);
  for (const id of new Set(owners)) if (/^[a-f0-9]{64}$/.test(id) && !live.has(id)) removeFixtures(id, true);
}
export async function cleanup() {
  try {
    removeFixtures(owner());
  } finally {
    await cleanupBuildOutput();
  }
}
export async function cleanupBuildOutput() {
  // Archives for release and diagnostics survive until their upload steps.
  const frontend = fileURLToPath(new URL('../..', import.meta.url));
  for (const path of [
    '../backend/target',
    'app/pwa/.next',
    'app/console/.next',
    'app/extension/.output',
    'app/mobile/dist',
    'app/mobile/android',
  ]) {
    // Next compiler caches are restored/saved separately by Actions; retain them.
    if (path.endsWith('.next')) {
      const { readdir } = await import('node:fs/promises');
      for (const name of await readdir(`${frontend}/${path}`).catch(() => []))
        if (name !== 'cache') await rm(`${frontend}/${path}/${name}`, { recursive: true, force: true });
    } else await rm(`${frontend}/${path}`, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode === '--files-only') await cleanupBuildOutput();
  else if (mode === '--fixtures-only') removeFixtures(owner());
  else if (mode === undefined) await cleanup();
  else throw new Error(`Unknown cleanup mode: ${mode}`);
}
