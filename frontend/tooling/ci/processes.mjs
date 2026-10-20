// Each command owns a process group, including pnpm/Gradle/browser descendants.
import { spawn } from 'node:child_process';

const children = new Set();
export function run(program, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(program, args, { detached: true, stdio: 'inherit', env: { ...process.env, ...env } });
    children.add(child);
    child.once('error', () => resolve(1));
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

export async function stopAll() {
  const signal = (name) => {
    for (const child of children) {
      if (!child.pid) continue;
      try {
        process.kill(-child.pid, name);
      } catch {
        /* already gone */
      }
    }
  };
  signal('SIGTERM');
  if ([...children].some((child) => child.exitCode === null && child.signalCode === null))
    await new Promise((done) => setTimeout(done, 3000));
  signal('SIGKILL');
  children.clear();
}

export function handleSignals() {
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ])
    process.once(signal, () => {
      void stopAll().then(() => process.exit(code));
    });
}
