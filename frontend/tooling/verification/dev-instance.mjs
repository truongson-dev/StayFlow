// Local fixtures join the current worktree/feature instance. CI owns its own namespace.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const lifecycle = fileURLToPath(
  new URL('../../../infrastructure/deployment/development/lifecycle.py', import.meta.url),
);

function call(command, ...args) {
  const prefix = process.env.STAYFLOW_DEV_INSTANCE ? ['--instance', process.env.STAYFLOW_DEV_INSTANCE] : [];
  const result = spawnSync('python3', [lifecycle, ...prefix, command, ...args.map(String)], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) throw new Error('Development fixture tracking failed; instance may be destroying.');
  return result.stdout;
}

export function registerDevFixture() {
  const ci = process.env.CI && !['false', '0'].includes(process.env.CI);
  if (process.env.FE_DOCKER_NAMESPACE || ci) {
    return { labels: [], child() {}, close() {} };
  }
  const context = JSON.parse(call('fixture-context', process.pid));
  let closed = false;
  return {
    labels: Object.entries(context.labels).flatMap(([key, value]) => ['--label', `${key}=${value}`]),
    child(process) {
      if (process?.pid) call('fixture-process', context.run, process.pid);
    },
    close() {
      if (!closed) {
        call('fixture-end', context.run);
        closed = true;
      }
    },
  };
}
