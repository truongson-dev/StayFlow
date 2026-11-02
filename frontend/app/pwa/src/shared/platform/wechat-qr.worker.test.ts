import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const native = vi.hoisted(() => ({
  decode: vi.fn(),
  mount: vi.fn(),
  rgbaDelete: vi.fn(),
  vectorDelete: vi.fn(),
  pointDelete: vi.fn(),
  textDelete: vi.fn(),
  analyze: vi.fn(),
}));
vi.mock('./qr-quality-analysis', () => ({
  QualityTracker: class {
    analyze = native.analyze;
  },
}));
vi.mock('wechat-qr-assets', () => ({
  cv: Promise.resolve({
    FS_createDataFile: native.mount,
    wechat_qrcode_WeChatQRCode: class {
      detectAndDecode = native.decode;
    },
    matFromImageData: () => ({ delete: native.rgbaDelete }),
    MatVector: class {
      size() {
        return 2;
      }
      get() {
        return { data32F: new Float32Array([1, 2, 3, 4]), delete: native.pointDelete };
      }
      delete = native.vectorDelete;
    },
  }),
  detect_prototxt: new Uint8Array(),
  detect_caffemodel: new Uint8Array(),
  sr_prototxt: new Uint8Array(),
  sr_caffemodel: new Uint8Array(),
}));
let context: { postMessage: ReturnType<typeof vi.fn>; onmessage: (event: { data: unknown }) => Promise<void> };
beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  native.analyze.mockReturnValue({ reason: 'ready' });
  native.decode.mockReturnValue({
    size: () => 2,
    get: (i: number) => ['first', 'second'][i],
    delete: native.textDelete,
  });
  context = { postMessage: vi.fn(), onmessage: async () => {} };
  vi.stubGlobal('self', context);
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        public data: Uint8ClampedArray,
        public width: number,
        public height: number,
      ) {}
    },
  );
  await import('./wechat-qr.worker');
  await context.onmessage({ data: { id: 1, type: 'init' } });
});
afterEach(() => vi.unstubAllGlobals());
const frame = () => ({ id: 2, type: 'frame', buffer: new ArrayBuffer(16), width: 2, height: 2, qualityHints: true });
it('quality hints never block the WeChat decoder', async () => {
  native.analyze.mockReturnValue({ reason: 'dark' });
  await context.onmessage({ data: frame() });
  expect(native.decode).toHaveBeenCalledOnce();
  expect(context.postMessage.mock.calls.at(-1)?.[0].result.guidance).toBe('dark');
});
it('returns every decoded code and deletes all native return objects', async () => {
  await context.onmessage({ data: frame() });
  const result = context.postMessage.mock.calls.at(-1)?.[0].result;
  expect(result.codes.map((code: { data: string }) => code.data)).toEqual(['first', 'second']);
  expect(result.codes[0].cornerPoints).toEqual([
    { x: 1, y: 2 },
    { x: 3, y: 4 },
  ]);
  expect(native.pointDelete).toHaveBeenCalledTimes(2);
  expect(native.textDelete).toHaveBeenCalledOnce();
  expect(native.rgbaDelete).toHaveBeenCalledOnce();
  expect(native.vectorDelete).toHaveBeenCalledOnce();
});
it('still frees native input and vector when decoding throws', async () => {
  native.decode.mockImplementationOnce(() => {
    throw new Error('native failure');
  });
  await context.onmessage({ data: frame() });
  expect(native.rgbaDelete).toHaveBeenCalledOnce();
  expect(native.vectorDelete).toHaveBeenCalledOnce();
  expect(context.postMessage).toHaveBeenLastCalledWith({ id: 2, error: 'QR decoder unavailable' });
});
