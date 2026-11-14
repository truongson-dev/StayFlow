import { describe, expect, it, vi } from 'vitest';
import type { AppUpdateNotice } from '@repo/entities/app-update';

// Only the keyboard hook of the lib slice needs the native runtime; the copy under test is plain text.
vi.mock('../../shared/lib/keyboard', () => ({ useKeyboardVisible: vi.fn() }));
vi.mock('../../shared/lib/app-state', () => ({
  isAppInBackground: vi.fn(),
  subscribeAppForeground: vi.fn(),
  useAppForeground: vi.fn(),
}));
import { appUpdateCopy, appUpdateStep } from './app-update-flow';

const notice = (action: AppUpdateNotice['action']): AppUpdateNotice => ({
  id: 'ANDROID:3294',
  version: '0.1.13',
  build: '3294',
  action,
});

describe('mobile update flow', () => {
  it('opens the store link at once and follows a Play update in the sheet', () => {
    expect(appUpdateStep('store')).toEqual({ apply: true, follow: false });
    expect(appUpdateStep('download')).toEqual({ apply: true, follow: true });
    // A running download and the restart are only shown: the sheet asks before restarting.
    expect(appUpdateStep('downloading')).toEqual({ apply: false, follow: true });
    expect(appUpdateStep('restart')).toEqual({ apply: false, follow: true });
  });

  it('names the release, the download progress and the restart', () => {
    expect(appUpdateCopy(notice('store'), null)).toEqual({
      title: { key: 'Có bản mới {0}', value: '0.1.13' },
      banner: 'Cập nhật',
      card: 'Cập nhật ngay',
    });
    expect(appUpdateCopy(notice('downloading'), 0.456).title).toEqual({ key: 'Đang tải bản mới… {0}%', value: 46 });
    expect(appUpdateCopy(notice('downloading'), null).title).toEqual({ key: 'Đang tải bản mới…' });
    expect(appUpdateCopy(notice('restart'), 1)).toMatchObject({ banner: 'Khởi động lại', card: 'Khởi động lại' });
  });
});
