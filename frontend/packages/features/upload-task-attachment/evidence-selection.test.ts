import { expect, it, vi } from 'vitest';
import type { FileInput } from '@repo/shared/platform';
import { EvidenceSelectionError, validateEvidenceSelection, uploadEvidenceSelection } from './evidence-selection';
const file: FileInput = {
  kind: 'uri',
  uri: 'file:///proof.jpg',
  name: 'proof.jpg',
  mediaType: 'image/jpeg',
  size: 1024,
};
it('counts previously uploaded files in the three-file limit', () => {
  expect(() => validateEvidenceSelection([file, file], 1)).not.toThrow();
  expect(() => validateEvidenceSelection([file, file], 2)).toThrow('3 tệp');
});
it('reports limits as translatable source copy rather than display text', () => {
  const failure = (files: FileInput[], existing: number) => {
    try {
      validateEvidenceSelection(files, existing);
    } catch (error) {
      return error;
    }
  };
  const limit = failure([file, file], 2);
  expect(limit).toBeInstanceOf(EvidenceSelectionError);
  expect((limit as EvidenceSelectionError).detail).toEqual({
    key: 'Mỗi công việc được thêm tối đa {0} tệp bằng chứng.',
    values: [3],
  });
  expect((failure([{ ...file, mediaType: 'image/heic' }], 0) as EvidenceSelectionError).detail.key).toMatch(
    /^Chọn ảnh/,
  );
});
it('enforces distinct image and video limits and rejects unsupported formats', () => {
  expect(() => validateEvidenceSelection([{ ...file, size: 11 * 1024 * 1024 }], 0)).toThrow();
  expect(() =>
    validateEvidenceSelection([{ ...file, mediaType: 'video/mp4', size: 49 * 1024 * 1024 }], 0),
  ).not.toThrow();
  expect(() => validateEvidenceSelection([{ ...file, mediaType: 'video/mp4', size: 51 * 1024 * 1024 }], 0)).toThrow();
  expect(() => validateEvidenceSelection([{ ...file, mediaType: 'image/heic' }], 0)).toThrow();
});

it('stops on failed upload and retries only drafts still pending', async () => {
  const first = { key: 'first', file };
  const second = { key: 'second', file: { ...file, name: 'second.jpg' } };
  let pending = [first, second];
  let uploaded = 0;
  const operations = {
    isCurrent: () => true,
    readExistingCount: async () => uploaded,
    upload: vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({}),
    onUploading: vi.fn(),
    onUploaded: (draft: typeof first) => {
      uploaded++;
      pending = pending.filter((item) => item.key !== draft.key);
    },
  };
  await expect(uploadEvidenceSelection(pending, operations)).rejects.toThrow('offline');
  expect(pending).toEqual([second]);
  expect(await uploadEvidenceSelection(pending, operations)).toBe(true);
  expect(operations.upload.mock.calls.map(([input]) => input.name)).toEqual(['proof.jpg', 'second.jpg', 'second.jpg']);
  expect(pending).toEqual([]);
});
it('does not upload after leaving the task while refreshing existing evidence', async () => {
  let current = true;
  const operations = {
    isCurrent: () => current,
    readExistingCount: async () => {
      current = false;
      return 0;
    },
    upload: vi.fn(),
    onUploading: vi.fn(),
    onUploaded: vi.fn(),
  };
  expect(await uploadEvidenceSelection([{ file }], operations)).toBe(false);
  expect(operations.upload).not.toHaveBeenCalled();
});
