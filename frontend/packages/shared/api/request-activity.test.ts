import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createHttpClient } from './http-client';
import { createRequestActivity } from './request-activity';
it('tracks concurrent writes through body parsing without consuming or cloning the response', async () => {
  const activity = createRequestActivity();
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream({
      start(controller) {
        body = controller;
      },
    }),
  );
  const clone = vi.spyOn(response, 'clone');
  const client = createHttpClient({
    baseUrl: 'https://example.test',
    onRequestStart: activity.start,
    fetcher: vi.fn().mockResolvedValue(response),
  });
  const result = client.request('/save', z.object({ ok: z.boolean() }), { method: 'POST', json: {} });
  await Promise.resolve();
  expect(activity.busy()).toBe(true);
  body.enqueue(new TextEncoder().encode('{"ok":true}'));
  body.close();
  expect((await result).ok).toBe(true);
  expect(activity.busy()).toBe(false);
  expect(clone).not.toHaveBeenCalled();
});
it('clears writes on transport errors and ignores reads', async () => {
  const activity = createRequestActivity();
  const finish = activity.start('PUT');
  const endRead = activity.start('GET');
  endRead();
  expect(activity.busy()).toBe(true);
  finish();
  finish();
  const client = createHttpClient({
    baseUrl: 'https://example.test',
    onRequestStart: activity.start,
    fetcher: vi.fn().mockRejectedValue(new Error('offline')),
  });
  expect((await client.request('/save', z.unknown(), { method: 'POST' })).ok).toBe(false);
  expect(activity.busy()).toBe(false);
});
