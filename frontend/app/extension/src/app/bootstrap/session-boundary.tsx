import { ApiRequestError } from '@repo/shared/api';
import { translateUi, useUiLanguage } from '@/shared/lib';
import { useEffect, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { ToastNotice, Button, Card, CardContent, Text, YStack } from '@di/ui';
import type { SessionState } from '@repo/entities/session';
import { useAppRuntime } from '../providers';
import { getBrowserOnline, subscribeBrowserOnline } from '@/shared/platform';

/** Refresh through the existing session workflow; never replay business mutations. */
export function SessionBoundary({
  session,
  children,
}: PropsWithChildren<{ session: NonNullable<SessionState['session']> }>) {
  useUiLanguage();
  const runtime = useAppRuntime();
  const online = useSyncExternalStore(subscribeBrowserOnline, getBrowserOnline);
  const [now, setNow] = useState(runtime.sessionStore.now());
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState<unknown>(null);
  const expiresAt = runtime.sessionStore.getState().timing?.accessDeadline ?? 0;
  const expired = now >= expiresAt;
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    setFailure(null);
    const attempt = async () => {
      setNow(runtime.sessionStore.now());
      if (!navigator.onLine || runtime.isTransitioning || runtime.queryClient.isMutating()) {
        if (!cancelled) timer = setTimeout(() => void attempt(), 1000);
        return;
      }
      try {
        await runtime.refreshSession.refresh();
      } catch (error) {
        if (!cancelled) {
          setFailure(error);
          timer = setTimeout(() => void attempt(), 15000);
        }
      }
    };
    timer = setTimeout(() => void attempt(), Math.max(0, expiresAt - runtime.sessionStore.now() - 30000));
    const expiry = setTimeout(
      () => setNow(runtime.sessionStore.now()),
      Math.max(0, expiresAt - runtime.sessionStore.now()),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(expiry);
    };
  }, [runtime, session, expiresAt, retry, online]);
  return (
    <YStack height="100dvh" width="100%" minHeight={0}>
      {!online && (
        <ToastNotice tone="info">
          {translateUi('Đang ngoại tuyến. Dữ liệu có thể chưa cập nhật; thao tác cần kết nối mạng.')}
        </ToastNotice>
      )}
      {expired && (
        <YStack padding="$lg">
          <Card>
            <CardContent>
              <Text>
                {translateUi('Phiên cần được gia hạn để tiếp tục công việc. Bản nháp được giữ trong cửa sổ này.')}
              </Text>
              {Boolean(failure) && (
                <ToastNotice tone="error" eventKey={failure}>
                  {translateUi(
                    failure instanceof ApiRequestError && failure.error.kind === 'network'
                      ? 'Chưa thể gia hạn phiên. Kiểm tra kết nối và thử lại.'
                      : failure instanceof ApiRequestError && failure.error.kind === 'validation'
                        ? 'Phản hồi máy chủ không tương thích với ứng dụng. Vui lòng liên hệ quản trị viên.'
                        : 'Chưa thể hoàn tất thao tác. Vui lòng thử lại hoặc liên hệ quản trị viên.',
                  )}
                </ToastNotice>
              )}
              <Button disabled={!online} onPress={() => setRetry((value) => value + 1)}>
                {translateUi('Thử gia hạn phiên')}
              </Button>
              <Button intent="danger" onPress={() => void runtime.signOut.signOut().catch(runtime.reportError)}>
                {translateUi('Đăng xuất')}
              </Button>
            </CardContent>
          </Card>
        </YStack>
      )}
      <div
        hidden={expired}
        style={{ display: expired ? 'none' : 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      >
        {children}
      </div>
    </YStack>
  );
}
