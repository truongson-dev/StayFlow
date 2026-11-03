import { QualityTracker } from './qr-quality-analysis';
const trackers = new Map<string, QualityTracker>();
let frame = 0;
import type { DecodedQr, QrWorkerRequest, QrWorkerResponse } from './qr-decoder-types';
let assets: typeof import('wechat-qr-assets');
let cv: Awaited<typeof assets.cv>;
let detector: InstanceType<typeof cv.wechat_qrcode_WeChatQRCode>;
const context = self as unknown as {
  onmessage: ((event: MessageEvent<QrWorkerRequest>) => void) | null;
  postMessage: (message: QrWorkerResponse) => void;
};
context.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      assets = await import('wechat-qr-assets');
      cv = await assets.cv;
      for (const [file, key] of [
        ['detect.prototxt', 'detect_prototxt'],
        ['detect.caffemodel', 'detect_caffemodel'],
        ['sr.prototxt', 'sr_prototxt'],
        ['sr.caffemodel', 'sr_caffemodel'],
      ] as const) {
        cv.FS_createDataFile('/', file, assets[key], true, false, false);
      }
      detector = new cv.wechat_qrcode_WeChatQRCode(
        'detect.prototxt',
        'detect.caffemodel',
        'sr.prototxt',
        'sr.caffemodel',
      );
      context.postMessage({ id: data.id });
      return;
    }
    const image = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
    const geometry = `${image.width}x${image.height}`;
    let tracker = trackers.get(geometry);
    if (!tracker) {
      // Keep guide and full-frame histories separate; neither retains image buffers.
      if (trackers.size >= 2) trackers.clear();
      tracker = new QualityTracker();
      trackers.set(geometry, tracker);
    }
    const analysis = data.qualityHints ? tracker.analyze(image, performance.now()) : null;
    const box = analysis?.box;
    let source = image,
      offsetX = 0,
      offsetY = 0;
    if (box && ++frame % 3 !== 0) {
      const pad = Math.max(8, box.ppm * 4);
      offsetX = Math.max(0, Math.floor(box.x - pad));
      offsetY = Math.max(0, Math.floor(box.y - pad));
      const width = Math.min(image.width - offsetX, Math.ceil(box.w + pad * 2)),
        height = Math.min(image.height - offsetY, Math.ceil(box.h + pad * 2));
      source = new ImageData(width, height);
      for (let y = 0; y < height; y++)
        source.data.set(
          image.data.subarray(
            ((offsetY + y) * image.width + offsetX) * 4,
            ((offsetY + y) * image.width + offsetX + width) * 4,
          ),
          y * width * 4,
        );
    }
    const rgba = cv.matFromImageData(source),
      points = new cv.MatVector();
    let texts: ReturnType<typeof detector.detectAndDecode> | undefined;
    try {
      texts = detector.detectAndDecode(rgba, points);
      const codes: DecodedQr[] = [];
      for (let i = 0; i < texts.size(); i++) {
        const data = texts.get(i),
          cornerPoints: DecodedQr['cornerPoints'] = [];
        if (i < points.size()) {
          const mat = points.get(i);
          try {
            for (let k = 0; k + 1 < mat.data32F.length; k += 2) {
              cornerPoints.push({ x: (mat.data32F[k] ?? 0) + offsetX, y: (mat.data32F[k + 1] ?? 0) + offsetY });
            }
          } finally {
            mat.delete();
          }
        }
        if (data) codes.push({ data, cornerPoints });
      }
      context.postMessage({ id: data.id, result: { codes, guidance: analysis?.reason } });
    } finally {
      texts?.delete();
      points.delete();
      rgba.delete();
    }
  } catch {
    context.postMessage({ id: data.id, error: 'QR decoder unavailable' });
  }
};
