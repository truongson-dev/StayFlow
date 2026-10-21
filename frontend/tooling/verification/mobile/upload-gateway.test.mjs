import { createServer, get } from 'node:http';
import { Buffer } from 'node:buffer';
import { expect, it } from 'vitest';
import { startUploadGateway } from './upload-gateway.mjs';

it('keeps one public port while the backend binds its own port and becomes available', async () => {
  let origin;
  const gateway = await startUploadGateway(0, () => origin, 0);
  const server = createServer((_request, response) => response.end('backend ready'));
  try {
    const publicUrl = `http://127.0.0.1:${gateway.port}`;
    expect((await fetch(publicUrl)).status).toBe(503);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${server.address().port}`;
    expect(await (await fetch(publicUrl)).text()).toBe('backend ready');
  } finally {
    await gateway.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

it('forwards the real upload exactly once and delays its accepted response without replacing it', async () => {
  const calls = [];
  const server = createServer((incoming, outgoing) => {
    const chunks = [];
    incoming.on('data', (chunk) => chunks.push(chunk));
    incoming.on('end', () => {
      calls.push({ method: incoming.method, url: incoming.url, body: Buffer.concat(chunks).toString() });
      outgoing.writeHead(201, { 'Content-Type': 'application/json' });
      outgoing.end(JSON.stringify({ id: 'real-attachment' }));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const gateway = await startUploadGateway(0, `http://127.0.0.1:${server.address().port}`, 100);
  try {
    const start = Date.now();
    const response = await fetch(
      `http://127.0.0.1:${gateway.port}/api/task/accommodations/h/tasks/t/attachments?purpose=evidence`,
      { method: 'POST', body: 'unchanged-upload' },
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'real-attachment' });
    expect(Date.now() - start).toBeGreaterThanOrEqual(90);
    expect(calls).toEqual([
      {
        method: 'POST',
        url: '/api/task/accommodations/h/tasks/t/attachments?purpose=evidence',
        body: 'unchanged-upload',
      },
    ]);
  } finally {
    await gateway.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

it.each(['downstream', 'gateway'])('closes the SSE upstream when %s closes after GET has completed', async (closer) => {
  let opened = 0;
  let closed = 0;
  const server = createServer((_incoming, outgoing) => {
    opened++;
    outgoing.on('close', () => closed++);
    outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' });
    outgoing.write('data: ready\n\n');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const gateway = await startUploadGateway(0, `http://127.0.0.1:${server.address().port}`, 0);
  const client = get(`http://127.0.0.1:${gateway.port}/stream`);
  client.on('error', () => {});
  let downstream;
  client.on('response', (response) => {
    downstream = response;
    response.on('error', () => {});
    response.resume();
  });
  try {
    await expect.poll(() => Boolean(downstream), { timeout: 2000 }).toBe(true);
    expect(opened).toBe(1);
    if (closer === 'downstream') downstream.destroy();
    else {
      const closing = gateway.close();
      expect(gateway.close()).toBe(closing);
      await closing;
    }
    await expect.poll(() => closed, { timeout: 2000 }).toBe(1);
  } finally {
    client.destroy();
    await gateway.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

it('gateway.close drains outbound sockets even before upstream response headers arrive', async () => {
  let opened = 0;
  let closed = 0;
  const server = createServer((_incoming, outgoing) => {
    opened++;
    outgoing.on('close', () => closed++);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const gateway = await startUploadGateway(0, `http://127.0.0.1:${server.address().port}`, 0);
  const client = get(`http://127.0.0.1:${gateway.port}/pending`);
  client.on('error', () => {});
  try {
    await expect.poll(() => opened, { timeout: 2000 }).toBe(1);
    await gateway.close();
    await expect.poll(() => closed, { timeout: 2000 }).toBe(1);
  } finally {
    client.destroy();
    await gateway.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

it('terminates downstream when an upstream SSE response breaks mid-stream', async () => {
  let upstream;
  const server = createServer((_incoming, outgoing) => {
    upstream = outgoing;
    outgoing.writeHead(200, { 'Content-Type': 'text/event-stream' });
    outgoing.write('data: ready\n\n');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const gateway = await startUploadGateway(0, `http://127.0.0.1:${server.address().port}`, 0);
  const client = get(`http://127.0.0.1:${gateway.port}/stream`);
  client.on('error', () => {});
  let downstream;
  client.on('response', (response) => {
    downstream = response;
    response.on('error', () => {});
    response.resume();
  });
  try {
    await expect.poll(() => Boolean(downstream), { timeout: 2000 }).toBe(true);
    upstream.destroy();
    await expect.poll(() => downstream.destroyed, { timeout: 2000 }).toBe(true);
  } finally {
    client.destroy();
    await gateway.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});
