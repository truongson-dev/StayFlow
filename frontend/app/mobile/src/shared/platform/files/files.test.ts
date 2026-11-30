import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const picker = vi.hoisted(() => vi.fn());
const saving = vi.hoisted(() => ({ pick: vi.fn(), create: vi.fn(), write: vi.fn() }));

vi.mock('expo-file-system', () => ({
  Directory: { pickDirectoryAsync: saving.pick },
  File: class extends Blob {
    static pickFileAsync = picker;
    exists: boolean;
    name = 'native.txt';
    constructor(uri: string) {
      super(['native bytes'], { type: 'text/plain', lastModified: 0 });
      this.exists = uri !== 'file:///missing';
    }
    override slice(): Blob {
      throw new Error("Creating blobs from 'ArrayBuffer' and 'ArrayBufferView' are not supported");
    }
  },
}));

import {
  createNativeMultipartPort,
  nativeFileInput,
  pickNativeTaskMedia,
  pickNativeSupportFile,
  saveNativeSupportFile,
} from './index';

describe('native multipart adapter (mocked filesystem)', () => {
  // Expo's patched native FormData stores Blob-compatible objects directly;
  // Node FormData would wrap them in Node File and discard the explicit name.
  beforeEach(() =>
    vi.stubGlobal(
      'FormData',
      class {
        private parts: [string, string | Blob][] = [];
        append(name: string, value: string | Blob) {
          this.parts.push([name, value]);
        }
        getAll(name: string) {
          return this.parts.filter(([key]) => key === name).map(([, value]) => value);
        }
      },
    ),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('reads URI metadata and preserves explicit upload name, type, bytes and repeated parts', async () => {
    const input = nativeFileInput('file:///native.txt', {
      name: 'evidence.txt',
      mediaType: 'application/octet-stream',
    });
    expect(input.size).toBe(12);
    const body = await createNativeMultipartPort().build([
      { kind: 'json', name: 'payload', value: { message: 'test' } },
      { kind: 'file', name: 'files', file: input },
      { kind: 'file', name: 'files', file: input },
    ]);
    const files = body.getAll('files');
    expect(files).toHaveLength(2);
    for (const file of files) {
      if (!(file instanceof Blob)) throw new Error('Expected blob');
      expect(file).toHaveProperty('name', 'evidence.txt');
      expect(file.type).toBe('application/octet-stream');
      expect(await file.text()).toBe('native bytes');
    }
    const json = body.getAll('payload')[0];
    if (!(json instanceof Blob)) throw new Error('Expected JSON part');
    expect(json.type).toBe('application/json');
    expect(JSON.parse(await json.text())).toEqual({ message: 'test' });
  });

  it('rejects missing files, stale file metadata and cancellation', async () => {
    expect(() => nativeFileInput('file:///missing')).toThrow('does not exist');
    const input = { ...nativeFileInput('file:///native.txt'), size: 999 };
    await expect(createNativeMultipartPort().build([{ kind: 'file', name: 'file', file: input }])).rejects.toThrow(
      'size does not match',
    );
    const controller = new AbortController();
    controller.abort();
    await expect(createNativeMultipartPort().build([], controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('native task evidence picker', () => {
  it('selects image and video with explicit MIME filters', async () => {
    picker.mockResolvedValue({ uri: 'file:///proof' });
    await pickNativeTaskMedia('image');
    expect(picker).toHaveBeenLastCalledWith(undefined, 'image/*');
    await pickNativeTaskMedia('video');
    expect(picker).toHaveBeenLastCalledWith(undefined, 'video/*');
  });
  it('treats cancellation as no file and preserves picker failures', async () => {
    picker.mockRejectedValueOnce({ code: 'ERR_PICKER_CANCELLED' });
    await expect(pickNativeTaskMedia('video')).resolves.toBeNull();
    picker.mockRejectedValueOnce(new Error('Cannot read video'));
    await expect(pickNativeTaskMedia('video')).rejects.toThrow('Cannot read video');
  });
});

describe('native support documents', () => {
  it('filters the PDF picker and treats cancellation as no selection', async () => {
    picker.mockRejectedValueOnce({ code: 'ERR_PICKER_CANCELLED' });
    expect(await pickNativeSupportFile('pdf')).toBeNull();
    expect(picker).toHaveBeenLastCalledWith(undefined, 'application/pdf');
  });
  it('does not write downloaded bytes after the session changes in the directory picker', async () => {
    saving.create.mockClear();
    saving.pick.mockResolvedValue({ createFile: saving.create });
    await expect(saveNativeSupportFile(new Blob(['pdf']), 'request.pdf', () => false)).rejects.toThrow(
      'Session changed',
    );
    expect(saving.create).not.toHaveBeenCalled();
  });
  it('saves the authenticated bytes only to the selected directory', async () => {
    saving.create.mockReturnValue({ write: saving.write });
    saving.pick.mockResolvedValue({ createFile: saving.create });
    await saveNativeSupportFile(
      new Blob(['pdf'], { type: 'application/pdf', lastModified: 0 }),
      '../request.pdf',
      () => true,
    );
    expect(saving.create).toHaveBeenLastCalledWith('.._request.pdf', 'application/pdf');
    expect(saving.write).toHaveBeenLastCalledWith(new TextEncoder().encode('pdf'));
  });
});
