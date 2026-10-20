// Local stand-in for DiFlow `POST /api/workflow/events`. It records every delivery attempt verbatim and answers with
// the status the verification selects, so outbox dispatch, retry and rejection run against real HTTP without DiFlow.
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';

export async function startDiflowSink() {
  const deliveries = [];
  let status = 201;
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const path = new URL(request.url ?? '/', 'http://sink').pathname;
      if (request.method === 'POST' && path === '/api/workflow/events') {
        deliveries.push({
          status,
          authorization: request.headers.authorization ?? null,
          contentType: request.headers['content-type'] ?? null,
          body,
        });
        response.writeHead(status).end();
      } else if (request.method === 'GET' && path === '/verification/deliveries') {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(deliveries));
      } else if (request.method === 'PUT' && path === '/verification/status' && /^[1-5][0-9]{2}$/.test(body)) {
        status = Number(body);
        response.writeHead(204).end();
      } else {
        response.writeHead(404).end();
      }
    });
  });
  // Like DiFlow's Tomcat (60 s), idle connections must outlive the backend's JDK HttpClient pool (30 s), so the
  // client always retires them first. With Node's 5 s default the sink closes a socket the client is reusing; the
  // JDK neither honours `Keep-Alive: timeout` nor retries a POST, so dispatch sees a transport failure and backs off.
  server.keepAliveTimeout = 65_000;
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Unable to start the local DiFlow sink');
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  };
}
