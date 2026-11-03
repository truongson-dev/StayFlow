'use client';
import { Suspense, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, Text, ToastNotice, YStack } from '@di/ui';
import { identityQueryOptions } from '@repo/entities/session';
import { AuthenticationPage, PasswordResetLinkPage } from '@/pages/authentication';
import { ConsoleNotFoundPage } from '@/pages/not-found';
import { useConsoleText } from '@/shared/i18n';
import { isKnownConsolePath } from '../config/known-route';
import { loginTypeFor } from '../config/navigation';
import { useConsoleRuntime } from '../providers';
import type { ConsoleRuntime } from '../providers/runtime';
import { ConsoleWorkspace } from './console-workspace';
function SessionApp({ runtime }: { runtime: ConsoleRuntime }) {
  const router = useRouter();
  const pathname = usePathname();
  const resettingPassword = pathname === '/reset-password';
  const { t } = useConsoleText();
  const [lastType, setLastType] = useState<string>();
  const state = useSyncExternalStore(
    runtime.sessionStore.subscribe,
    runtime.sessionStore.getState,
    runtime.sessionStore.getState,
  );
  const startup = useSyncExternalStore(
    runtime.remembered.store.subscribe,
    runtime.remembered.store.getState,
    runtime.remembered.store.getState,
  );
  const signInStatus = useSyncExternalStore(
    runtime.signIn.store.subscribe,
    () => runtime.signIn.store.getState().status,
    () => runtime.signIn.store.getState().status,
  );
  const scope = String(state.scopeId);
  const identity = useQuery({
    ...identityQueryOptions(runtime.client, scope),
    enabled: !!state.session && !resettingPassword,
  });
  // The account type outlives its session, so an expired session returns to the matching sign-in form.
  const signedInType = identity.data?.type;
  if (signedInType && signedInType !== lastType) setLastType(signedInType);
  const loginType = loginTypeFor(pathname ?? '/', lastType);
  if (resettingPassword)
    return <PasswordResetLinkPage reset={runtime.resetPasswordByLink} onBack={() => router.push('/login')} />;
  if (startup.status !== 'ready')
    return (
      <YStack minHeight="100dvh" alignItems="center" justifyContent="center" gap={16} padding={32}>
        <Text>
          {startup.status === 'restoring' ? t('Đang khôi phục đăng nhập…') : t('Chưa thể khôi phục phiên đăng nhập.')}
        </Text>
        {startup.status === 'error' && (
          <>
            <Button onPress={() => void runtime.remembered.restore()}>{t('Thử lại')}</Button>
            <Button intent="outline" onPress={() => void runtime.remembered.discard().catch(() => undefined)}>
              {t('Dùng tài khoản khác')}
            </Button>
          </>
        )}
      </YStack>
    );
  // A verified code keeps its busy form until the Workspace's account and rights are cached.
  if (!state.session || signInStatus === 'verifying-otp')
    return <AuthenticationPage type={loginType} signIn={runtime.signIn} recovery={runtime.recovery} />;
  if (identity.isPending)
    return (
      <YStack padding={32}>
        <Text>{t('Đang tải tài khoản…')}</Text>
      </YStack>
    );
  if (identity.isError || !identity.data || !['OWNER', 'AGENCY', 'ADMIN', 'STAFF'].includes(identity.data.type))
    return (
      <YStack padding={32} gap={16}>
        <ToastNotice
          tone="error"
          eventKey={identity.error}
          action={{ label: t('Thử lại'), onPress: () => void identity.refetch() }}
        >
          {t('Không tải được tài khoản Console hoặc phiên đã hết hạn.')}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được tài khoản Console.')} onRetry={() => void identity.refetch()} />
        <Button
          intent="outline"
          onPress={() => {
            void runtime.signOut().catch(() => undefined);
          }}
        >
          {t('Đăng xuất')}
        </Button>
      </YStack>
    );
  return (
    <Suspense
      fallback={
        <YStack padding={32}>
          <Text>{t('Đang tải…')}</Text>
        </YStack>
      }
    >
      <ConsoleWorkspace key={scope} runtime={runtime} sessionScope={scope} identity={identity.data} />
    </Suspense>
  );
}
export function ConsoleApp() {
  const runtime = useConsoleRuntime();
  const { t } = useConsoleText();
  const pathname = usePathname() || '/';
  if (!isKnownConsolePath(pathname)) return <ConsoleNotFoundPage />;
  return runtime ? (
    <SessionApp runtime={runtime} />
  ) : (
    <YStack padding={32}>
      <Text>{t('Đang khởi động Console…')}</Text>
    </YStack>
  );
}
