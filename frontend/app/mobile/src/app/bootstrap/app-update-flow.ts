import type { AppUpdateNotice } from '@repo/entities/app-update';
import { markText } from '../../shared/lib';

/**
 * What "Cập nhật" does for each notice. A store/test-link notice opens the destination; a Play notice starts the
 * in-app download and follows it in the update sheet, which is also the restart confirmation.
 */
export function appUpdateStep(action: AppUpdateNotice['action']): { apply: boolean; follow: boolean } {
  if (action === 'download') return { apply: true, follow: true };
  if (action === 'downloading' || action === 'restart') return { apply: false, follow: true };
  return { apply: true, follow: false };
}

/** Banner title and the action labels (Vietnamese source keys, translated by the caller). */
export function appUpdateCopy(
  notice: AppUpdateNotice,
  progress: number | null,
): { title: { key: string; value?: string | number }; banner: string; card: string } {
  if (notice.action === 'downloading')
    return progress === null
      ? { title: { key: markText('Đang tải bản mới…') }, banner: markText('Xem'), card: markText('Xem tiến độ') }
      : {
          title: {
            key: markText('Đang tải bản mới… {0}%'),
            value: Math.round(Math.min(1, Math.max(0, progress)) * 100),
          },
          banner: markText('Xem'),
          card: markText('Xem tiến độ'),
        };
  if (notice.action === 'restart')
    return {
      title: { key: markText('Đã tải xong bản mới {0}'), value: notice.version ?? '' },
      banner: markText('Khởi động lại'),
      card: markText('Khởi động lại'),
    };
  return {
    title: { key: markText('Có bản mới {0}'), value: notice.version ?? '' },
    banner: markText('Cập nhật'),
    card: markText('Cập nhật ngay'),
  };
}
