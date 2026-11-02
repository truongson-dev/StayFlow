import type { QrFrameResult, QrWorkerRequest, QrWorkerResponse } from './qr-decoder-types';
export interface QrDecoder {
  read(image: ImageData, qualityHints: boolean): Promise<QrFrameResult>;
  stop(): void;
}
/** One worker/session; cancellation and timeout release its WASM heap. No payload logging. */
export function prepareQrDecoder(signal: AbortSignal): Promise<QrDecoder> {
  if (signal.aborted) return Promise.reject(new DOMException('Cancelled', 'AbortError'));
  let worker: Worker;
  try {
    worker = new Worker(new URL('./wechat-qr.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return Promise.reject(new Error('QR worker unavailable'));
  }
  let id = 0,
    closed = false;
  let pending:
    | {
        id: number;
        resolve: (value: QrWorkerResponse) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;
  const stop = (error: Error = new DOMException('Cancelled', 'AbortError')) => {
    if (closed) return;
    closed = true;
    worker.terminate();
    signal.removeEventListener('abort', abort);
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = undefined;
    }
  };
  const abort = () => stop();
  signal.addEventListener('abort', abort, { once: true });
  worker.onerror = () => stop(new Error('QR worker failed'));
  worker.onmessage = ({ data }: MessageEvent<QrWorkerResponse>) => {
    if (!pending || data.id !== pending.id) return;
    const job = pending;
    pending = undefined;
    clearTimeout(job.timer);
    if (data.error) {
      job.reject(new Error(data.error));
      stop();
    } else job.resolve(data);
  };
  const call = (request: QrWorkerRequest, transfer: Transferable[] = [], timeout = 10000) =>
    new Promise<QrWorkerResponse>((resolve, reject) => {
      if (closed || signal.aborted) {
        reject(new DOMException('Cancelled', 'AbortError'));
        return;
      }
      if (pending) {
        reject(new Error('QR frame already in flight'));
        return;
      }
      const timer = setTimeout(() => stop(new Error('QR decoder timed out')), timeout);
      pending = { id: request.id, resolve, reject, timer };
      try {
        worker.postMessage(request, transfer);
      } catch {
        stop(new Error('QR worker unavailable'));
      }
    });
  const ready = call({ id: ++id, type: 'init' }, [], 30000).then(() => ({
    stop: () => stop(),
    read: async (image: ImageData, qualityHints: boolean) => {
      const buffer = image.data.buffer as ArrayBuffer;
      const response = await call(
        { id: ++id, type: 'frame', width: image.width, height: image.height, buffer, qualityHints },
        [buffer],
      );
      if (!response.result) throw new Error('Invalid QR response');
      return response.result;
    },
  }));
  // A caller can begin model loading alongside a pending permission prompt.
  void ready.catch(() => {});
  return ready;
}
