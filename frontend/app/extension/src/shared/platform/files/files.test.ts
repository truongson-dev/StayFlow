import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserFileInput, createBrowserMultipartPort, pickBrowserFile } from './index';

describe('browser multipart adapter', () => {
  it('preserves repeated binary files and JSON content type on the wire', async () => {
    const input = browserFileInput(
      new File([new Uint8Array([0, 127, 255])], 'proof.bin', { type: 'application/octet-stream' }),
    );
    const body = await createBrowserMultipartPort().build([
      { kind: 'json', name: 'payload', value: { note: 'Phòng 203' } },
      { kind: 'text', name: 'label', value: 'proof' },
      { kind: 'file', name: 'files', file: input },
      { kind: 'file', name: 'files', file: input },
    ]);
    const request = new Request('https://example.test/upload', { method: 'POST', body });
    const parsed = await request.formData();
    expect(parsed.getAll('label')).toEqual(['proof']);
    const payload = parsed.getAll('payload')[0];
    expect(payload).toBeInstanceOf(File);
    if (!(payload instanceof File)) throw new Error('Expected JSON part');
    expect(payload.type).toBe('application/json');
    expect(JSON.parse(await payload.text())).toEqual({ note: 'Phòng 203' });
    const files = parsed.getAll('files');
    expect(files).toHaveLength(2);
    for (const file of files) {
      if (!(file instanceof File)) throw new Error('Expected file');
      expect(file.name).toBe('proof.bin');
      expect(file.type).toBe('application/octet-stream');
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([0, 127, 255]));
    }
  });

  it('rejects cancelled builds and inaccessible native URI input', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(createBrowserMultipartPort().build([], controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      createBrowserMultipartPort().build([
        {
          kind: 'file',
          name: 'files',
          file: { kind: 'uri', uri: 'file:///proof', name: 'proof', mediaType: '', size: 1 },
        },
      ]),
    ).rejects.toThrow('Browser uploads require');
  });
});

describe('browser file picker lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());
  function setup() {
    const input = {
      type: '',
      accept: '',
      files: [] as File[],
      onchange: null as (() => void) | null,
      oncancel: null as (() => void) | null,
      click: vi.fn(),
    };
    vi.stubGlobal('document', { createElement: () => input });
    return input;
  }
  it('returns upload metadata for a selected video and releases handlers', async () => {
    const input = setup();
    const pending = pickBrowserFile('video/mp4');
    input.files = [new File(['video'], 'proof.mp4', { type: 'video/mp4' })];
    input.onchange?.();
    await expect(pending).resolves.toMatchObject({ kind: 'blob', name: 'proof.mp4', mediaType: 'video/mp4', size: 5 });
    expect(input.accept).toBe('video/mp4');
    expect(input.onchange).toBeNull();
    expect(input.oncancel).toBeNull();
  });
  it('cancels selection on dialog cancellation or screen disposal', async () => {
    const input = setup();
    const cancelled = pickBrowserFile('image/*');
    input.oncancel?.();
    await expect(cancelled).resolves.toBeNull();
    const controller = new AbortController();
    const aborted = pickBrowserFile('video/*', controller.signal);
    controller.abort();
    await expect(aborted).resolves.toBeNull();
    expect(input.onchange).toBeNull();
    expect(input.oncancel).toBeNull();
  });
});
