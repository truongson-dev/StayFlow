import { useAppToast } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/**
 * Tells the creator that an account made on an email that already signs in joined that login: the person keeps their
 * existing password and the one typed here was ignored. Said from the event, not the dialog, because the dialog closes.
 */
export function useExistingLoginNotice() {
  const { t } = useConsoleText();
  const toast = useAppToast();
  return (created: { usesExistingLogin?: boolean }) => {
    if (created.usesExistingLogin)
      toast.show({
        id: 'existing-login',
        tone: 'info',
        message: t('Email này đã có tài khoản StayFlow. Người dùng đăng nhập bằng mật khẩu hiện có.'),
      });
  };
}
