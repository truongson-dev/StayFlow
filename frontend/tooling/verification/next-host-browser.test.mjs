import { expect, it } from 'vitest';
import { startConsoleHost } from './console-host.mjs';

it.runIf(process.env.FE_CONSOLE_DRAWER_BROWSER_TEST === '1')(
  'serves two actual built Next hosts concurrently on distinct ports',
  async () => {
    const results = await Promise.allSettled([startConsoleHost(), startConsoleHost()]);
    const hosts = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    try {
      for (const result of results) if (result.status === 'rejected') throw result.reason;
      expect(hosts).toHaveLength(2);
      expect(hosts[0].port).not.toBe(hosts[1].port);
      for (const host of hosts) expect((await fetch(host.origin + '/login')).status).toBe(200);
    } finally {
      await Promise.all(hosts.map((host) => host.stop()));
    }
  },
  40_000,
);
