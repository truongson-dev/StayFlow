import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { FileInput } from '@repo/shared/platform';
import { createEvidenceCompletion } from './complete-task-evidence';

const file: FileInput = {
  kind: 'uri',
  uri: 'file:///proof.jpg',
  name: 'proof.jpg',
  mediaType: 'image/jpeg',
  size: 1024,
};
const attachment = {
  id: 'a',
  purpose: 'evidence',
  filename: 'proof.jpg',
  mediaType: 'image/jpeg',
  sizeBytes: 1024,
  uploadedAt: '2026-09-15T00:00:00Z',
};
const task = {
  id: 'task',
  accommodationId: 'hotel',
  roomId: null,
  reservationId: null,
  category: 'other',
  content: 'test',
  status: 'completed',
  createdByStaffId: 'staff',
  origin: 'manual',
  ownerStaffId: 'staff',
  canClaim: false,
  createdAt: '2026-09-15T00:00:00Z',
  updatedAt: '2026-09-15T00:00:00Z',
};
function setup(existing = 0) {
  let stored = existing;
  let fail = true;
  const calls: string[] = [];
  const answers: (string | null)[] = [];
  const notes: (string | null)[] = [];
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    if (new URL(String(url)).pathname.endsWith('/complete')) {
      calls.push('complete');
      answers.push(new URL(String(url)).searchParams.get('cashCollected'));
      notes.push(new URL(String(url)).searchParams.get('note'));
      return Response.json(task);
    }
    if (init?.method === 'POST') {
      calls.push('upload');
      if (stored === 1 && fail) {
        fail = false;
        return new Response('{}', { status: 503 });
      }
      stored++;
      return Response.json({ ...attachment, id: String(stored) });
    }
    calls.push('read');
    return Response.json(Array.from({ length: stored }, (_, i) => ({ ...attachment, id: String(i) })));
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return {
    calls,
    answers,
    notes,
    queryClient,
    run: createEvidenceCompletion({
      queryClient,
      client: createHttpClient({ baseUrl: 'https://example.invalid', fetcher }),
      sessionScope: 'session',
      accommodationId: 'hotel',
      multipart: { build: async () => new FormData() },
    }),
  };
}
it('does not complete after a partial upload failure and retry sends only remaining evidence', async () => {
  const { run, calls, queryClient } = setup();
  let pending = [
    { key: '1', file },
    { key: '2', file },
  ];
  const observer = {
    isCurrent: () => true,
    onUploading: vi.fn(),
    onUploaded: (draft: { key: string }) => {
      pending = pending.filter((item) => item.key !== draft.key);
    },
    onCompleting: vi.fn(),
  };
  await expect(run('task', pending, observer)).rejects.toThrow();
  expect(calls).toEqual(['read', 'upload', 'read', 'upload']);
  expect(pending.map((item) => item.key)).toEqual(['2']);
  expect(await run('task', pending, observer)).toBe(true);
  expect(calls.slice(4)).toEqual(['read', 'upload', 'complete']);
  expect(pending).toEqual([]);
  queryClient.clear();
});
it('does not complete when the page leaves after the last upload', async () => {
  const { run, calls, queryClient } = setup();
  let current = true;
  expect(
    await run('task', [{ key: '1', file }], {
      isCurrent: () => current,
      onUploading: vi.fn(),
      onUploaded: () => {
        current = false;
      },
      onCompleting: vi.fn(),
    }),
  ).toBe(false);
  expect(calls).toEqual(['read', 'upload']);
  queryClient.clear();
});
it('completes with no photo, video or note: nothing is read or uploaded first', async () => {
  const { run, calls, notes, queryClient } = setup();
  const onCompleting = vi.fn();
  expect(
    await run('task', [], { isCurrent: () => true, onUploading: vi.fn(), onUploaded: vi.fn(), onCompleting }),
  ).toBe(true);
  expect(calls).toEqual(['complete']);
  expect(notes).toEqual([null]);
  expect(onCompleting).toHaveBeenCalledOnce();
  queryClient.clear();
});
it('can retry completion using evidence already uploaded without uploading it again', async () => {
  const { run, calls, queryClient } = setup(1);
  expect(
    await run('task', [], { isCurrent: () => true, onUploading: vi.fn(), onUploaded: vi.fn(), onCompleting: vi.fn() }),
  ).toBe(true);
  expect(calls).toEqual(['complete']);
  queryClient.clear();
});
it('sends the housekeeper answer whether the guest paid their cash order and their note with the completion', async () => {
  const { run, calls, answers, notes, queryClient } = setup(1);
  const observer = { isCurrent: () => true, onUploading: vi.fn(), onUploaded: vi.fn(), onCompleting: vi.fn() };
  expect(await run('task', [], observer)).toBe(true);
  expect(await run('task', [], observer, { cashCollected: true, note: 'Khách gửi lại 5.000đ' })).toBe(true);
  expect(await run('task', [], observer, { cashCollected: false })).toBe(true);
  expect(calls).toEqual(['complete', 'complete', 'complete']);
  expect(answers).toEqual([null, 'true', 'false']);
  expect(notes).toEqual([null, 'Khách gửi lại 5.000đ', null]);
  queryClient.clear();
});
