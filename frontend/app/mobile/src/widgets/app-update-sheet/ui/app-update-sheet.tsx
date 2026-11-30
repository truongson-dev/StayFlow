import { ContentDialog } from '@di/ui/option-dialog.native';
import { Button, CheckCircle, Download, Stack, Text, XStack } from '@di/ui';
import { useMobileText } from '../../../shared/lib';

/**
 * Google Play's in-app update after the user asked for it: the download runs in the background ("Để sau" only hides
 * this sheet), then this sheet is the restart confirmation. The app decides when it opens.
 */
export function AppUpdateSheet({
  phase,
  version,
  progress,
  busy,
  error,
  onRestart,
  onClose,
}: {
  phase: 'downloading' | 'restart';
  version?: string;
  /** 0..1 while Play reports it. */
  progress: number | null;
  busy: boolean;
  error: 'busy' | 'failed' | null;
  onRestart: () => void;
  onClose: () => void;
}) {
  const { t } = useMobileText();
  const ready = phase === 'restart';
  const percent = progress === null ? null : Math.round(Math.min(1, Math.max(0, progress)) * 100);
  const title = ready
    ? t('Đã tải xong. Khởi động lại để dùng bản mới')
    : percent === null
      ? t('Đang tải bản mới…')
      : t('Đang tải bản mới… {0}%', percent);
  return (
    <ContentDialog
      title={t('Cập nhật ứng dụng')}
      onClose={onClose}
      footer={
        ready ? (
          <XStack gap={8}>
            <Button flex={1} disabled={busy} onPress={onRestart}>
              {t('Khởi động lại')}
            </Button>
            <Button flex={1} intent="outline" onPress={onClose}>
              {t('Để sau')}
            </Button>
          </XStack>
        ) : (
          <XStack>
            <Button intent="ghost" onPress={onClose}>
              {t('Để sau')}
            </Button>
          </XStack>
        )
      }
    >
      <Stack gap={12}>
        <XStack gap={12} alignItems="center">
          <Stack
            width={48}
            height={48}
            borderRadius={12}
            alignItems="center"
            justifyContent="center"
            backgroundColor={ready ? '$operationsSuccessSurfaceThemed' : '$operationsInfoSurfaceThemed'}
          >
            {ready ? (
              <CheckCircle size={26} color="$operationsSuccessTextThemed" />
            ) : (
              <Download size={26} color="$actionTextThemed" />
            )}
          </Stack>
          <Stack flex={1} minWidth={0} gap={2}>
            <Text fontSize={17} lineHeight={23} fontWeight="700" color="$mobileTextPrimary">
              {title}
            </Text>
            {version && (
              <Text fontSize={13} lineHeight={18} color="$mobileTextSecondary">
                {t('Phiên bản {0}', version)}
              </Text>
            )}
          </Stack>
        </XStack>
        {!ready && (
          <XStack
            height={8}
            borderRadius={8}
            overflow="hidden"
            backgroundColor="$mobileBorderMuted"
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: percent ?? 0 }}
          >
            <Stack flex={(percent ?? 0) / 100} backgroundColor="$mobileActionLink" />
            <Stack flex={1 - (percent ?? 0) / 100} />
          </XStack>
        )}
        <Text color="$mobileTextSecondary">
          {ready ? t('Hãy kết thúc thao tác đang làm trước') : t('Bạn vẫn có thể tiếp tục làm việc.')}
        </Text>
        {error && (
          <Text color="$operationsDangerTextThemed" role="alert">
            {error === 'busy'
              ? t('Hãy kết thúc thao tác đang chạy rồi thử lại.')
              : t('Chưa thể cập nhật. Vui lòng thử lại.')}
          </Text>
        )}
      </Stack>
    </ContentDialog>
  );
}
