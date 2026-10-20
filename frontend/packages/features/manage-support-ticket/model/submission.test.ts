import { describe, it, expect, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createSupportSubmission, validateSupportFiles } from './submission';
import type { FileInput } from '@repo/shared/platform';
const now = '2026-09-13T12:00:00Z';
const ticket = {
  id: 't',
  code: 'TK26-0001',
  accommodationId: 'h',
  agencyId: null,
  senderType: 'STAFF',
  senderId: 's',
  category: 'USAGE',
  content: 'Help',
  status: 'OPEN',
  handlingParty: 'AGENCY',
  createdAt: now,
  updatedAt: now,
};
const file: FileInput = { kind: 'blob', name: 'screen.png', mediaType: 'image/png', size: 1, blob: new Blob(['x']) };
const attachment = {
  id: 'a',
  ticketId: 't',
  messageId: null,
  originalFilename: file.name,
  contentType: file.mediaType,
  sizeBytes: file.size,
  createdAt: now,
};
const multipart = { build: vi.fn(async () => new FormData()) };
describe('Support submission recovery', () => {
  it('retries file upload without recreating a ticket or changing saved content', async () => {
    let uploads = 0;
    const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/tickets')) return Response.json(ticket);
      if (init?.method === 'POST')
        return ++uploads === 1 ? Response.json({ message: 'Failed' }, { status: 500 }) : Response.json([attachment]);
      return Response.json([]);
    });
    const submit = createSupportSubmission({
      client: createHttpClient({ baseUrl: 'https://test.example', fetcher }),
      queryClient: new QueryClient(),
      sessionScope: 's',
      getScope: () => 's',
      accommodationId: 'h',
      multipart,
    });
    await expect(submit.submit({ category: 'USAGE', content: 'Help', files: [file] })).rejects.toThrow();
    expect(submit.saved).toBe(true);
    expect(await submit.submit({ category: 'BUG', content: 'Changed', files: [] })).toBe('t');
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/tickets'))).toHaveLength(1);
    expect(uploads).toBe(2);
    expect(submit.saved).toBe(false);
  });
  it('reconciles a committed upload whose response was lost and preserves the reply ID', async () => {
    let uploaded = false;
    const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/messages'))
        return Response.json({
          id: 'm',
          ticketId: 't',
          senderType: 'STAFF',
          senderId: 's',
          content: 'Reply',
          createdAt: now,
        });
      expect(String(url)).toContain('messageId=m');
      if (init?.method === 'POST') {
        uploaded = true;
        throw new Error('Connection lost');
      }
      return Response.json(uploaded ? [{ ...attachment, messageId: 'm' }] : []);
    });
    const submit = createSupportSubmission({
      client: createHttpClient({ baseUrl: 'https://test.example', fetcher }),
      queryClient: new QueryClient(),
      sessionScope: 's',
      getScope: () => 's',
      accommodationId: 'h',
      multipart,
    });
    const input = { ticketId: 't', content: 'Reply', files: [file] };
    await expect(submit.submit(input)).rejects.toThrow();
    await expect(submit.submit(input)).resolves.toBe('t');
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2);
  });
  it('keeps an internal note private while retrying its attachments beside a public composer', async () => {
    let uploads = 0;
    const bodies: unknown[] = [];
    const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/messages')) {
        const body = JSON.parse(String(init?.body));
        bodies.push(body);
        return Response.json({
          id: body.internal ? 'note' : 'reply',
          ticketId: 't',
          senderType: 'AGENCY',
          senderId: 'a',
          content: body.content,
          internal: body.internal ?? false,
          createdAt: now,
        });
      }
      expect(String(url)).toContain('messageId=note');
      if (init?.method === 'POST')
        return ++uploads === 1
          ? Response.json({ message: 'Failed' }, { status: 500 })
          : Response.json([{ ...attachment, messageId: 'note' }]);
      return Response.json([]);
    });
    const queryClient = new QueryClient();
    const dependencies = {
      client: createHttpClient({ baseUrl: 'https://test.example', fetcher }),
      queryClient,
      sessionScope: 's',
      getScope: () => 's',
      accommodationId: 'h',
      multipart,
    };
    const note = createSupportSubmission({ ...dependencies, internal: true });
    const reply = createSupportSubmission(dependencies);
    await expect(note.submit({ ticketId: 't', content: 'Private context', files: [file] })).rejects.toThrow();
    await reply.submit({ ticketId: 't', content: 'Customer reply', files: [] });
    await note.submit({ ticketId: 't', content: 'Changed draft', files: [] });
    expect(bodies).toEqual([{ content: 'Private context', internal: true }, { content: 'Customer reply' }]);
    expect(uploads).toBe(2);
    expect(note.saved).toBe(false);
    queryClient.clear();
  });
  it('blocks uploads after session changes during ticket creation', async () => {
    let scope = 's';
    const fetcher = vi.fn(async () => {
      scope = 'other';
      return Response.json(ticket);
    });
    const submit = createSupportSubmission({
      client: createHttpClient({ baseUrl: 'https://test.example', fetcher }),
      queryClient: new QueryClient(),
      sessionScope: 's',
      getScope: () => scope,
      accommodationId: 'h',
      multipart,
    });
    await expect(submit.submit({ category: 'USAGE', content: 'Help', files: [file] })).rejects.toThrow(
      'Session changed',
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('validates actual supported types, count, empty files and size before IO', () => {
    expect(() => validateSupportFiles([file])).not.toThrow();
    expect(() => validateSupportFiles([{ ...file, mediaType: 'video/mp4' }])).toThrow();
    expect(() => validateSupportFiles([{ ...file, size: 0 }])).toThrow();
    expect(() => validateSupportFiles([{ ...file, size: 10 * 1024 * 1024 + 1 }])).toThrow();
    expect(() => validateSupportFiles(Array(6).fill(file))).toThrow();
  });
});
