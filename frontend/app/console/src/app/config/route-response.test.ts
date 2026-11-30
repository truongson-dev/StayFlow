import { expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { consoleRouteResponse } from './route-response';

it('leaves a known route for the existing persona and permission checks', () => {
  const response = consoleRouteResponse(new NextRequest('https://example.test/owner/subscriptions'));
  expect(response.status).toBe(200);
  expect(response.headers.get('x-middleware-next')).toBe('1');
});
it('marks an unknown screen 404 before streaming, including under the Console base path', () => {
  const request = new NextRequest('https://example.test/console/unknown', { nextConfig: { basePath: '/console' } });
  const response = consoleRouteResponse(request);
  expect(response.status).toBe(404);
  expect(response.headers.get('x-middleware-next')).toBe('1');
});
