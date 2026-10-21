import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { namespaceServiceArguments } from '../../verification/headless-service-ports.mjs';

// Opt-in real Docker proof: no pulls, no host network, only test-owned containers.
const images = JSON.parse(await readFile(new URL('../config.json', import.meta.url), 'utf8'));
const source = await readFile(new URL('../../verification/headless-service-ports.mjs', import.meta.url), 'utf8');
const suffix = randomBytes(6).toString('hex');
const parent = `stayflow-port-test-${suffix}`;
const owned = [];
const run = (args, input) => {
  const result = spawnSync('docker', args, { encoding: 'utf8', input, timeout: 30000 });
  if (result.status !== 0) throw new Error(`Docker fixture command failed: ${args[0]}`);
  return result.stdout.trim();
};
const start = (name, args) => {
  owned.push(name);
  return run([
    'run',
    '--detach',
    '--pull',
    'never',
    '--name',
    name,
    '--label',
    `io.stayflow.ci.fixture=${suffix}`,
    '--label',
    `io.stayflow.ci.owner=${parent}`,
    ...args,
  ]);
};
const node = (script) => run(['exec', parent, 'node', '--input-type=module', '-e', script]);
const wait = async (check) => {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    try {
      if (check()) return;
    } catch {
      /* service still booting */
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  throw new Error('Fixture service did not become ready');
};
try {
  start(parent, [
    '--network',
    'bridge',
    '--entrypoint',
    'node',
    process.env.FE_FIXTURE_NAMESPACE_IMAGE ?? images.playwrightImage,
    '-e',
    'setInterval(() => {}, 1000)',
  ]);
  const fixtures = [];
  for (const index of [0, 1]) {
    // Claims remain in this disposable parent container until all services are removed.
    const ports = JSON.parse(
      node(source + '\nconst lease = await claimHeadlessServicePorts(); console.log(JSON.stringify(lease.ports));'),
    );
    const args = namespaceServiceArguments(ports);
    const db = `${parent}-db-${index}`,
      mail = `${parent}-mail-${index}`,
      voice = `${parent}-voice-${index}`;
    const network = ['--network', `container:${parent}`];
    start(db, [
      ...network,
      '--memory',
      '256m',
      '--tmpfs',
      '/var/lib/postgresql/data',
      '-e',
      'POSTGRES_DB=headless',
      '-e',
      'POSTGRES_USER=headless',
      '-e',
      `POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}`,
      '-e',
      `PGPORT=${ports.postgres}`,
      images.postgresImage,
      ...args.postgres,
    ]);
    start(mail, [...network, '--memory', '96m', images.mailpitImage, ...args.mail]);
    start(voice, [
      ...network,
      '--memory',
      '192m',
      images.livekitImage,
      '--dev',
      '--bind',
      '127.0.0.1',
      ...args.voice,
      '--keys',
      `fixture${index}: ${randomBytes(32).toString('hex')}`,
    ]);
    fixtures.push({ ports, db, mail, voice, marker: `fixture_${index}` });
  }
  const sql = (fixture, statement) =>
    run(
      ['exec', '-i', fixture.db, 'psql', '-U', 'headless', '-d', 'headless', '-At', '-v', 'ON_ERROR_STOP=1'],
      statement,
    );
  for (const fixture of fixtures) {
    await wait(
      () => spawnSync('docker', ['exec', fixture.db, 'pg_isready', '-U', 'headless'], { stdio: 'ignore' }).status === 0,
    );
    assert.equal(sql(fixture, 'SHOW port;'), String(fixture.ports.postgres));
    sql(fixture, `CREATE TABLE ${fixture.marker}(value text); INSERT INTO ${fixture.marker} VALUES ('only-here');`);
    await wait(
      () =>
        node(`const r=await fetch('http://127.0.0.1:${fixture.ports.livekitHttp}'); console.log(r.status)`) === '200',
    );
    await wait(
      () =>
        node(
          `const r=await fetch('http://127.0.0.1:${fixture.ports.mailHttp}/api/v1/messages'); console.log(r.status)`,
        ) === '200',
    );
  }
  for (const [index, fixture] of fixtures.entries()) {
    assert.equal(sql(fixture, `SELECT count(*) FROM ${fixture.marker};`), '1');
    assert.equal(sql(fixture, `SELECT count(*) FROM pg_tables WHERE tablename='${fixtures[1 - index].marker}';`), '0');
    assert.equal(run(['inspect', '--format', '{{json .HostConfig.PortBindings}}', fixture.db]), '{}');
  }
  // Each SMTP listener stores only the message delivered to its own disposable Mailpit.
  for (const fixture of fixtures) {
    node(String.raw`import { createConnection } from 'node:net';
        const socket = createConnection({ host:'127.0.0.1',port:${fixture.ports.smtp} });
        const commands = ['EHLO fixture\r\n','MAIL FROM:<fixture@example.test>\r\n','RCPT TO:<guest@example.test>\r\n','DATA\r\n','Subject: ${fixture.marker}\r\nFrom: fixture@example.test\r\nTo: guest@example.test\r\n\r\n${fixture.marker}\r\n.\r\n','QUIT\r\n'];
        socket.setTimeout(5000,()=>socket.destroy(new Error('SMTP timeout')));
        let buffer='';
        await new Promise((resolve,reject)=>{socket.on('error',reject);socket.on('end',resolve);socket.on('data',chunk=>{buffer+=chunk;const lines=buffer.split('\r\n');buffer=lines.pop();if(lines.some(line=>/^\d{3} /.test(line)) && commands.length)socket.write(commands.shift());});});`);
  }
  for (const fixture of fixtures) {
    await wait(() => {
      const response = JSON.parse(
        node(
          `const r=await fetch('http://127.0.0.1:${fixture.ports.mailHttp}/api/v1/messages'); console.log(JSON.stringify(await r.json()))`,
        ),
      );
      return response.messages?.length === 1 && response.messages[0].Subject === fixture.marker;
    });
  }
  // Deliberate caller failure must still remove the two databases, mail stores and RTC listeners.
  throw new Error('expected-fixture-failure');
} catch (error) {
  assert.equal(error.message, 'expected-fixture-failure');
} finally {
  for (const name of owned.reverse()) {
    const label = spawnSync(
      'docker',
      ['inspect', '--format', '{{index .Config.Labels "io.stayflow.ci.fixture"}}', name],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    if (label.status === 0 && label.stdout.trim() === suffix) run(['rm', '--force', '--volumes', name]);
  }
}
for (const name of owned) assert.notEqual(spawnSync('docker', ['inspect', name], { stdio: 'ignore' }).status, 0);

console.info(
  'PASS: two isolated fixture service sets, independent PostgreSQL/mail state, LiveKit listeners, and failure cleanup.',
);
