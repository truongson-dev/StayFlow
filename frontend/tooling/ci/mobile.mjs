// The native container belongs to the same CI job and shares only its workspace/network.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { docker } from './cleanup.mjs';
import { run, handleSignals, stopAll } from './processes.mjs';

handleSignals();
const owner = process.env.FE_DOCKER_NAMESPACE;
if (!/^[a-f0-9]{64}$/.test(owner ?? '')) throw new Error('Android JVM tests require an owning CI container');
const name = `stayflow-mobile-${owner.slice(0, 12)}`;
let code;
try {
  if (process.argv[2] === 'build') {
    const { androidImage: pinnedImage } = JSON.parse(await readFile(new URL('./config.json', import.meta.url), 'utf8'));
    const parent = JSON.parse(docker(['inspect', owner]))[0];
    const workspace = parent.Mounts.find((mount) => mount.Destination === resolve('..'));
    const remote =
      workspace?.Type === 'bind' && /^[a-f0-9]{32}$/.test(parent.Config.Labels?.['io.stayflow.ci.remote'] ?? '');
    if (!remote && (workspace?.Type !== 'volume' || workspace.Name !== parent.Name.slice(1)))
      throw new Error('Expected a private runner workspace volume');
    const cache =
      remote &&
      parent.Mounts.find((mount) => mount.Type === 'bind' && mount.Destination === process.env.FE_REMOTE_CACHE);
    if (remote && !cache) throw new Error('Missing leased compiler cache mount');
    const importedImage = remote && process.env.FE_REMOTE_ANDROID_IMAGE;
    if (importedImage && !/^sha256:[a-f0-9]{64}$/.test(importedImage))
      throw new Error('Invalid provisioned Android image config digest');
    const image = importedImage || pinnedImage;
    await mkdir('.ci-gradle', { recursive: true });
    docker([
      'run',
      '--pull=never',
      '--detach',
      '--rm',
      '--init',
      '--name',
      name,
      '--label',
      `io.stayflow.ci.owner=${owner}`,
      '--label',
      'io.stayflow.ci.component=frontend',
      '--network',
      `container:${owner}`,
      '--mount',
      remote
        ? `type=bind,source=${workspace.Source},target=${workspace.Destination}`
        : `type=volume,source=${workspace.Name},target=${workspace.Destination}`,
      ...(cache ? ['--mount', `type=bind,source=${cache.Source},target=${cache.Destination}`] : []),
      ...['CI_ANDROID_WORKERS', 'CI_METRO_WORKERS', 'CI_CMAKE_WORKERS'].flatMap((key) =>
        process.env[key] ? ['--env', `${key}=${process.env[key]}`] : [],
      ),
      '--env',
      `GRADLE_USER_HOME=${resolve('.ci-gradle')}`,
      '--workdir',
      process.cwd(),
      '--env',
      'CI=true',
      image,
      'sleep',
      'infinity',
    ]);
    // Build the APK first; run JVM tests in this same disposable container afterward.
    code = await run('docker', ['exec', name, 'bash', 'tooling/ci/mobile.sh', 'build']);
  } else if (process.argv[2] === 'test') {
    code = await run('docker', ['exec', name, 'bash', 'tooling/ci/mobile.sh', 'test']);
  } else throw new Error('Expected build or test');
} finally {
  await stopAll();
  await mkdir('test-results/ci/mobile', { recursive: true });
  const logs = spawnSync('docker', ['logs', name], { encoding: 'utf8' });
  await writeFile('test-results/ci/mobile/container.log', `${logs.stdout ?? ''}${logs.stderr ?? ''}`);
}
process.exitCode = code;
