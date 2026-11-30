import { randomInt } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Keep namespace service assignments exclusive across cooperating fixtures.
 * Services bind directly; a claim does not probe or promise OS port availability.
 * The range excludes ephemeral client ports, and claims live until services stop.
 */
export async function claimHeadlessServicePorts({
  names = ['postgres', 'smtp', 'mailHttp', 'livekitHttp', 'livekitTcp', 'livekitUdp'],
  minimumPort = 20000,
  maximumPort = 29999,
} = {}) {
  if (
    !Number.isInteger(minimumPort) ||
    !Number.isInteger(maximumPort) ||
    minimumPort < 1024 ||
    maximumPort > 65535 ||
    minimumPort > maximumPort
  )
    throw new Error('Invalid fixture port range');
  const directory = join(tmpdir(), `stayflow-fixture-ports-${process.getuid?.() ?? 'local'}`);
  await mkdir(directory, { recursive: true });
  const ephemeral = await readFile('/proc/sys/net/ipv4/ip_local_port_range', 'utf8')
    .then((value) => value.trim().split(/\s+/).map(Number))
    .catch(() => [49152, 65535]);
  const claims = new Map();
  const ports = {};
  const close = async () => {
    for (const [name, claim] of claims) {
      await unlink(claim);
      claims.delete(name);
    }
  };
  try {
    for (const name of names) {
      const udp = name === 'livekitUdp';
      const count = maximumPort - minimumPort + 1;
      const start = randomInt(count);
      for (let attempt = 0; attempt < count; attempt++) {
        const port = minimumPort + ((start + attempt) % count);
        // Browser/HTTP clients allocate ephemeral source ports during service startup.
        if (port >= ephemeral[0] && port <= ephemeral[1]) continue;
        const claim = join(directory, `${udp ? 'udp' : 'tcp'}-${port}`);
        try {
          const file = await open(claim, 'wx', 0o600);
          await file.close();
        } catch (error) {
          if (error.code === 'EEXIST') continue;
          throw error;
        }
        claims.set(name, claim);
        ports[name] = port;
        break;
      }
      if (!ports[name]) throw new Error('No unclaimed non-ephemeral fixture port available');
    }
    return { ports, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** Verified against pinned Mailpit 1.27.8 / LiveKit 1.13.6 help; local Docker publishing keeps its defaults. */
export function namespaceServiceArguments(ports) {
  return {
    postgres: ['postgres', '-p', String(ports.postgres), '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'],
    mail: ['--smtp', `127.0.0.1:${ports.smtp}`, '--listen', `127.0.0.1:${ports.mailHttp}`, '--disable-version-check'],
    voice: [
      '--config-body',
      JSON.stringify({
        port: ports.livekitHttp,
        rtc: { tcp_port: ports.livekitTcp, udp_port: ports.livekitUdp, use_external_ip: false, node_ip: '127.0.0.1' },
      }),
    ],
  };
}
