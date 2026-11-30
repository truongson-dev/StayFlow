// Component interaction/layout tests render @di/ui alone; no app/backend build.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { run, stopAll } from './processes.mjs';

const port = process.env.FE_UI_TEST_PORT ?? '19889';
const url = `http://127.0.0.1:${port}/feedback.html`;
const host = spawn(
  'pnpm',
  ['exec', 'vite', '--config', 'vite.config.ts', '--host', '127.0.0.1', '--port', port, '--strictPort'],
  {
    cwd: resolve('packages/ui'),
    detached: true,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' },
  },
);
async function cleanup() {
  await stopAll();
  if (host.pid) {
    try {
      process.kill(-host.pid, 'SIGTERM');
    } catch {
      /* already exited */
    }
  }
}
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    void cleanup().then(() => process.exit(130));
  });
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (host.exitCode !== null) throw new Error('UI component host stopped');
    try {
      ready = (await fetch(url)).ok;
    } catch {
      /* startup */
    }
    if (ready) break;
    await new Promise((done) => setTimeout(done, 250));
  }
  if (!ready) throw new Error('UI component host did not become ready');
  process.exitCode = await run('node', ['tooling/ci/run-tests.mjs', 'component-ui'], {
    UI_FEEDBACK_URL: url,
    UI_DRAWER_URL: `http://127.0.0.1:${port}/drawer.html`,
    UI_FOCUS_URL: `http://127.0.0.1:${port}/focus.html`,
    UI_CURSOR_URL: `http://127.0.0.1:${port}/cursor.html`,
  });
} finally {
  await cleanup();
}
