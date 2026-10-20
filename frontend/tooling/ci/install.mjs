// Registry metadata timeouts can leave pnpm alive with no sockets or progress.
// Bound the complete process group; retry only a timeout, never a lockfile error.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function install({ timeoutSeconds = 360, env = process.env } = {}) {
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > 360)
    throw new Error('Invalid install deadline');
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = spawnSync(
      'timeout',
      [
        '--signal=TERM',
        '--kill-after=10s',
        `${timeoutSeconds}s`,
        'pnpm',
        'install',
        '--frozen-lockfile',
        ...(env.FE_REMOTE_CACHE ? ['--store-dir', `${env.FE_REMOTE_CACHE}/pnpm`] : []),
        env.PNPM_CACHE_HIT === 'true' ? '--offline' : '--prefer-offline',
      ],
      { env, stdio: 'inherit' },
    );
    const code = result.status ?? 1;
    if (![124, 137].includes(code) || attempt === 1) return code;
    console.warn('Dependency install timed out; retrying once with the same frozen lockfile and populated cache');
  }
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = install();
