import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';

/** The Console banner's words: this installation sends nothing to DiFlow, so there is nothing live to wait for. */
export const analysisNotConnected = {
  title: { key: 'Chưa kết nối phân tích quy trình' },
  description: {
    key: 'Hệ thống chưa gửi dữ liệu vận hành sang máy chủ phân tích DiFlow, nên chưa có điểm nghẽn hay lượt đang xử lý. Sơ đồ quy trình vẫn xem được; liên hệ quản trị hệ thống để bật kết nối.',
  },
} as const satisfies Record<string, Message>;

/**
 * A failed live stream speaks about the analysis server, never about the sign-in: the session has its own refresh
 * and sign-out, so a stream failure must not tell a signed-in user their session expired (R7-android-02). A refusal
 * (401, 403, 404) ends the subscription; anything else is retried with backoff.
 */
export function processStreamErrorMessage(error: unknown): Message {
  if (
    error instanceof ApiRequestError &&
    error.error.kind === 'http' &&
    (error.error.status === 401 || error.error.status === 403 || error.error.status === 404)
  )
    return { key: 'Không mở được dữ liệu trực tiếp của quy trình này.' };
  return { key: 'Mất kết nối với máy chủ phân tích. Đang thử kết nối lại…' };
}
