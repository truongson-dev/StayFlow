import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { resolve } from 'node:path';
import { redact } from './fixture-evidence.mjs';

// Cancellation cannot depend on a worker surviving the CI runner's later SIGKILL.
// Keep one owner hook for all hosts; normal stop still allows graceful shutdown.
const ownedHosts = new Set();
const killOwnedHosts = () => {
  for (const kill of ownedHosts) kill();
};
const cancelOwner = (signal) => {
  killOwnedHosts();
  // Preserve other owners' signal handlers; otherwise restore the default termination.
  if (process.listenerCount(signal) === 1) {
    process.off(signal, cancelOwner);
    process.kill(process.pid, signal);
  }
};
function registerOwner(kill) {
  if (ownedHosts.size === 0) {
    process.on('exit', killOwnedHosts);
    process.on('SIGINT', cancelOwner);
    process.on('SIGTERM', cancelOwner);
  }
  ownedHosts.add(kill);
  return () => {
    ownedHosts.delete(kill);
    if (ownedHosts.size === 0) {
      process.off('exit', killOwnedHosts);
      process.off('SIGINT', cancelOwner);
      process.off('SIGTERM', cancelOwner);
    }
  };
}

/** Own a child and drain both pipes from spawn through close, retaining bounded diagnostics. */
export function spawnHost(command, args, { onOutput, ...options } = {}) {
  const detached = options.detached ?? true;
  const child = spawn(command, args, { ...options, detached, stdio: ['ignore', 'pipe', 'pipe'] });
  // Separate tails: verbose stdout must not push the final stderr line out of the diagnostics.
  const tails = { stdout: '', stderr: '' };
  const output = () =>
    Object.entries(tails)
      .filter(([, tail]) => tail)
      .map(([name, tail]) => `[${name}]\n${tail}`)
      .join('\n');
  let spawnError;
  let closed = false;
  const completion = new Promise((done) =>
    child.once('close', () => {
      closed = true;
      signal('SIGKILL'); // The leader can exit while descendants still own resources.
      unregister();
      done();
    }),
  );
  child.on('error', (error) => {
    spawnError = error;
  });
  for (const name of ['stdout', 'stderr']) {
    const stream = child[name];
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      const text = tails[name] + stripVTControlCharacters(chunk);
      onOutput?.(text);
      tails[name] = text.slice(-16_384);
    });
  }
  const failure = (message) =>
    new Error(
      redact(
        `${message} (exit code=${child.exitCode}, signal=${child.signalCode})${spawnError ? `: ${spawnError.message}` : ''}\nLast host output:\n${output() || '(empty)'}`,
      ),
    );
  let stopping;
  const signal = (name) => {
    if (!child.pid) return;
    try {
      if (detached) process.kill(-child.pid, name);
      else child.kill(name);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  };
  const unregister = registerOwner(() => signal('SIGKILL'));
  const stop = () =>
    (stopping ??= (async () => {
      if (closed) return;
      signal('SIGTERM');
      const timer = setTimeout(() => signal('SIGKILL'), 5000);
      let deadline;
      try {
        await Promise.race([
          completion,
          new Promise((_, reject) => {
            deadline = setTimeout(() => reject(failure('Test host did not stop within 6000ms')), 6000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        clearTimeout(deadline);
      }
    })());
  return {
    child,
    completion,
    stop,
    failure,
    get output() {
      return output();
    },
    get stopped() {
      return closed || Boolean(spawnError) || child.exitCode !== null || child.signalCode !== null;
    },
  };
}

/** The server binds its own socket; the advertised URL must contain its actual, nonzero port. */
export async function startServerHost(command, args, { timeoutMs = 30_000, readyPath = '/', ...options } = {}) {
  let origin;
  const host = spawnHost(command, args, {
    ...options,
    onOutput: (output) => {
      const match = output.match(/Local:\s+(http:\/\/127\.0\.0\.1:(\d+))(?=[/\s]|$)/);
      if (match && Number(match[2]) > 0) origin = match[1];
    },
  });
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (host.stopped) {
        await host.stop();
        throw host.failure('Test host stopped before readiness');
      }
      if (origin) {
        try {
          const response = await fetch(origin + readyPath, {
            signal: globalThis.AbortSignal.timeout(Math.max(1, Math.min(1000, deadline - Date.now()))),
          });
          await response.body?.cancel();
          if (response.ok && !host.stopped) return Object.assign(host, { origin, port: Number(new URL(origin).port) });
        } catch {
          /* Startup is asynchronous; each probe has its own bound. */
        }
      }
      await Promise.race([host.completion, delay(Math.min(100, Math.max(0, deadline - Date.now())))]);
    }
    throw host.failure(`Test host did not become ready within ${timeoutMs}ms`);
  } catch (error) {
    await host.stop();
    throw error;
  }
}

export function startNextHost(app, { development = false, port = 0, env = {}, ...options } = {}) {
  return startServerHost(
    process.execPath,
    [
      resolve(`app/${app}/node_modules/next/dist/bin/next`),
      ...(development ? ['dev', '--webpack'] : ['start']),
      '--hostname',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    {
      cwd: resolve(`app/${app}`),
      env: { ...process.env, NODE_ENV: development ? 'development' : 'production', ...env },
      ...options,
    },
  );
}
