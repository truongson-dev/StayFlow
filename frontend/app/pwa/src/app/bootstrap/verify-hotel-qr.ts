import { requestCheckinOptions } from '@repo/entities/checkin-group';
import type { HttpClient } from '@repo/shared/api';

export const HOTEL_QR_CHECK_TIMEOUT_MS = 10_000;
export class HotelQrCheckError extends Error {
  constructor(readonly reason: 'not-found' | 'unavailable' | 'timeout') {
    super(reason);
  }
}

/** App entry coordination: an existing public/schema-validated read, bounded across fetch and body decoding. */
export async function verifyHotelQr(client: HttpClient, accommodationId: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new DOMException('Hotel QR validation cancelled', 'AbortError');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: () => void = () => undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      cancel = () => {
        controller.abort();
        reject(new DOMException('Hotel QR validation cancelled', 'AbortError'));
      };
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) {
        cancel();
        return;
      }
      timer = setTimeout(() => {
        controller.abort();
        reject(new HotelQrCheckError('timeout'));
      }, HOTEL_QR_CHECK_TIMEOUT_MS);
    });
    const result = await Promise.race([deadline, requestCheckinOptions(client, accommodationId, controller.signal)]);
    if (!result.ok)
      throw new HotelQrCheckError(
        result.error.kind === 'http' && result.error.status === 404 ? 'not-found' : 'unavailable',
      );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    controller.abort();
  }
}
