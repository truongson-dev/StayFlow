// Keep the compiled bundle immutable; each shard gets its own fixture origin and copy.
import { cp, mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { startSocketRelay } from './socket-relay.mjs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export async function privateExtensionBuild(source = resolve('app/extension/.output/chrome-mv3')) {
  const relay = await startSocketRelay({ hostname: 'localhost' });
  const port = relay.port;
  let directory;
  try {
    directory = await mkdtemp(join(tmpdir(), 'stayflow-extension-shard-'));
    await cp(source, directory, { recursive: true, dereference: true });
    let replacements = 0;
    async function rewrite(path) {
      for (const entry of await readdir(path, { withFileTypes: true })) {
        const file = join(path, entry.name);
        if (entry.isDirectory()) await rewrite(file);
        else if (/\.(js|json|html)$/.test(entry.name)) {
          const source = await readFile(file, 'utf8');
          const next = source.replaceAll('http://localhost:18763', `http://localhost:${port}`);
          if (source !== next) {
            replacements++;
            await writeFile(file, next);
          }
        }
      }
    }
    await rewrite(directory);
    if (!replacements) throw new Error('Extension build does not contain the expected fixture origin');
    return {
      env: {
        FE_EXTENSION_FIXTURE_PORT: String(port),
        FE_EXTENSION_FIXTURE_SOCKET: relay.path,
        FE_CHECKIN_EXTENSION_PATH: directory,
        FE_CHECKOUT_EXTENSION_PATH: directory,
      },
      cleanup: async () => {
        await relay.close();
        await rm(directory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    if (directory) await rm(directory, { recursive: true, force: true });
    await relay.close();
    throw error;
  }
}
