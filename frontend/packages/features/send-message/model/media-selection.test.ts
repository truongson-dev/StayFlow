import { describe, expect, it } from 'vitest';
import { messageMediaPolicy } from '@repo/entities/conversation';
import type { FileInput } from '@repo/shared/platform';
import { appendMessageMedia, removeMessageMedia, selectedMessageFiles } from './media-selection';
const file: FileInput = { kind: 'uri', uri: 'file:///a.jpg', name: 'a.jpg', size: 1, mediaType: 'image/jpeg' };
describe('message media selection', () => {
  it('retains every overflow file with an error and accepts only the shared limit', () => {
    const picked = Array.from({ length: messageMediaPolicy.maxAttachments + 2 }, (_, i) => ({
      ...file,
      name: `${i}.jpg`,
    }));
    const selection = appendMessageMedia([], picked);
    expect(selectedMessageFiles(selection)).toEqual(picked.slice(0, messageMediaPolicy.maxAttachments));
    expect(selection.slice(messageMediaPolicy.maxAttachments).map((item) => item.problem)).toEqual(['limit', 'limit']);
  });
  it('removes one file, preserves order and permits a later camera addition', () => {
    const selection = appendMessageMedia(
      [],
      Array.from({ length: messageMediaPolicy.maxAttachments }, (_, i) => ({ ...file, name: `${i}.jpg` })),
    );
    const removed = removeMessageMedia(selection, 4);
    const next = appendMessageMedia(removed, [{ ...file, name: 'camera.jpg' }]);
    expect(selectedMessageFiles(next).map((item) => item.name)).toEqual([
      '0.jpg',
      '1.jpg',
      '2.jpg',
      '3.jpg',
      '5.jpg',
      '6.jpg',
      '7.jpg',
      '8.jpg',
      '9.jpg',
      'camera.jpg',
    ]);
    expect(selection).toHaveLength(messageMediaPolicy.maxAttachments);
  });
  it('reports each invalid file without consuming capacity or discarding valid siblings', () => {
    const boundary = { ...file, size: messageMediaPolicy.maxBytes };
    const selection = appendMessageMedia(
      [],
      [
        { ...file, size: messageMediaPolicy.maxBytes + 1 },
        { ...file, mediaType: 'application/pdf' },
        { ...file, size: 0 },
        boundary,
        { ...file, mediaType: 'video/mp4', name: 'clip.mp4' },
      ],
    );
    expect(selection.map((item) => item.problem)).toEqual(['size', 'type', 'size', undefined, undefined]);
    expect(selectedMessageFiles(selection)).toEqual([boundary, selection[4]!.file]);
    expect(removeMessageMedia(selection, 1).map((item) => item.problem)).toEqual([
      'size',
      'size',
      undefined,
      undefined,
    ]);
  });
  it.each([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/gif',
    'audio/mpeg',
  ])('refuses %s', (mediaType) => {
    expect(appendMessageMedia([], [{ ...file, mediaType }])[0]?.problem).toBe('type');
  });
  it.each(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])(
    'accepts %s',
    (mediaType) => {
      expect(selectedMessageFiles(appendMessageMedia([], [{ ...file, mediaType }]))).toHaveLength(1);
    },
  );
});
