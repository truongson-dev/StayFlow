import { Button, LoadFailedState, Text, ToastNotice, YStack } from '@di/ui';
import { useConsoleText } from '@/shared/i18n';

/**
 * Rights not loaded yet: a failed first read reports and retries, a Staff without a hotel cannot have any, otherwise
 * they are loading. Sign-out stays available.
 */
export function RightsUnavailable({
  rights,
  missingStaffHotel,
  eventKey,
  onSignOut,
}: {
  rights: { isError: boolean; error: unknown; refetch: () => unknown };
  missingStaffHotel: boolean;
  /** Re-announces the missing-hotel notice per signed-in account. */
  eventKey: unknown;
  onSignOut: () => void;
}) {
  const { t } = useConsoleText();
  return (
    <YStack gap={16} padding={32}>
      {rights.isError ? (
        <>
          <ToastNotice
            tone="error"
            eventKey={rights.error}
            action={{ label: t('Thử lại'), onPress: () => void rights.refetch() }}
          >
            {t('Không tải được quyền tài khoản.')}
          </ToastNotice>
          <LoadFailedState message={t('Chưa tải được quyền tài khoản.')} onRetry={() => void rights.refetch()} />
        </>
      ) : missingStaffHotel ? (
        <ToastNotice tone="error" eventKey={eventKey}>
          {t('Không tải được quyền tài khoản.')}
        </ToastNotice>
      ) : (
        // Loading is not a failure, so it is plain text rather than an error notice.
        <Text>{t('Đang tải quyền…')}</Text>
      )}
      <Button intent="ghost" onPress={onSignOut}>
        {t('Đăng xuất')}
      </Button>
    </YStack>
  );
}

/** A hotel link this account may not open; nothing of that hotel is queried. */
export function HotelLinkDenied({ onBack, onSignOut }: { onBack: () => void; onSignOut: () => void }) {
  const { t } = useConsoleText();
  return (
    <YStack padding={32} gap={16}>
      <Text>{t('Bạn không có quyền thực hiện thao tác này.')}</Text>
      <Button onPress={onBack}>{t('Quay lại')}</Button>
      <Button intent="ghost" onPress={onSignOut}>
        {t('Đăng xuất')}
      </Button>
    </YStack>
  );
}

/** The hotel record or rights are still on their way. */
export function WorkspaceOpening() {
  const { t } = useConsoleText();
  return (
    <YStack padding={32}>
      <Text>{t('Đang mở Console…')}</Text>
    </YStack>
  );
}
