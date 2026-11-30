import { startNextHost } from './server-host.mjs';

/** Built Console with a kernel-assigned port; caller owns the browser and awaits stop(). */
export function startConsoleHost() {
  return startNextHost('console', {
    env: {
      STAYFLOW_DEV_ENV: 'provided',
      STAYFLOW_BUILD_ENV: 'provided',
      CONSOLE_API_BASE_URL: 'http://127.0.0.1:18763',
    },
  });
}

/** Saves a remembered Console session before the page loads, as "Ghi nhớ đăng nhập" does. */
export function rememberConsoleSession(page, origin, session) {
  return page.addInitScript(
    ({ origin, session }) => {
      const key =
        'stayflow.session.v1.' +
        Array.from(JSON.stringify([origin, 'console']))
          .map((c) => c.charCodeAt(0).toString(16).padStart(4, '0'))
          .join('');
      globalThis.localStorage.setItem(
        key,
        JSON.stringify({ version: 1, id: 'fixture-session', savedAt: Date.now(), session }),
      );
    },
    { origin, session },
  );
}
