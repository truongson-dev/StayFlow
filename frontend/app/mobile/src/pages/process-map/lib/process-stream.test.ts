import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import { processStreamErrorMessage } from './process-stream';

const http = (status: number, code?: string) =>
  new ApiRequestError({ kind: 'http', message: 'API request failed', status, code });

describe('process stream error copy (R7-android-02)', () => {
  it('never tells a signed-in user their session expired when the live stream is refused', () => {
    // The generic error copy reads a 401 as an expired session; the stream's own copy never does.
    for (const error of [http(401, 'AUTHENTICATION_FAILED'), http(403), http(404, 'ANALYTIC_PROCESS_NOT_FOUND')]) {
      const message = processStreamErrorMessage(error);
      expect(message).toEqual({ key: 'Không mở được dữ liệu trực tiếp của quy trình này.' });
      expect(message.key).not.toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
  });

  it('names the analysis server for anything the subscription retries', () => {
    for (const error of [
      http(500),
      http(503),
      new ApiRequestError({ kind: 'network', message: 'Offline' }),
      new Error('stream closed'),
    ])
      expect(processStreamErrorMessage(error)).toEqual({
        key: 'Mất kết nối với máy chủ phân tích. Đang thử kết nối lại…',
      });
  });
});
