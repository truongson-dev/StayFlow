// The leased host starts the unchanged srv device driver as soon as the APK is ready.
import { readFile, writeFile, rename } from 'node:fs/promises';
const source = process.env.SOURCE_SHA;
if (!/^[a-f0-9]{40}$/.test(source ?? '')) throw new Error('Missing device source identity');
const root = 'test-results/ci';
await writeFile(`${root}/remote-device-request.tmp`, JSON.stringify({ source }));
await rename(`${root}/remote-device-request.tmp`, `${root}/remote-device-request.json`);
const deadline = Date.now() + 45 * 60_000;
while (Date.now() < deadline) {
  const raw = await readFile(`${root}/remote-device-result.json`, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (raw) {
    const result = JSON.parse(raw);
    if (result.source !== source || !Number.isInteger(result.code)) throw new Error('Wrong device result');
    process.exit(result.code);
  }
  await new Promise((done) => setTimeout(done, 1000));
}
throw new Error('Remote device completion deadline exceeded');
