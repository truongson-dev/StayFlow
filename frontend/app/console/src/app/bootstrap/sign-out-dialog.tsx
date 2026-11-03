import { Button, Text, XStack } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { useConsoleText } from '@/shared/i18n';
import type { SignOut } from './use-sign-out';

/** Confirms leaving this session; the work shift stays as it is. */
export function SignOutDialog({ signOut }: { signOut: SignOut }) {
  const { t } = useConsoleText();
  const { logout, setLogoutOpen } = signOut;
  return (
    <ContentDialog
      title={t('Đăng xuất')}
      closeLabel={t('Đóng')}
      closePlacement="header"
      onClose={() => {
        if (!logout.isPending) setLogoutOpen(false);
      }}
    >
      <Text>{t('Đăng xuất khỏi phiên này? Ca làm việc vẫn được giữ nguyên.')}</Text>
      <XStack gap={8} flexWrap="wrap" justifyContent="flex-end">
        <Button intent="ghost" disabled={logout.isPending} onPress={() => setLogoutOpen(false)}>
          {t('Quay lại')}
        </Button>
        <Button intent="danger" disabled={logout.isPending} onPress={() => logout.mutate()}>
          {t(logout.isPending ? 'Đang đăng xuất…' : 'Đăng xuất')}
        </Button>
      </XStack>
    </ContentDialog>
  );
}
