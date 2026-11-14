import { Button, Camera, Card, LockKeyhole, Settings, Stack, Text } from '@di/ui';
import { useMobileIconFrame, useMobileText } from '../../../shared/lib';

export function CameraPermissionCard({ canAskAgain, onRequest }: { canAskAgain: boolean; onRequest: () => void }) {
  const { t } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const { darkFrame: warningFrame } = useMobileIconFrame('actionWarningTextThemed');
  return (
    <Card
      width="100%"
      maxWidth={400}
      paddingHorizontal={24}
      paddingVertical={22}
      borderRadius={24}
      borderWidth={0}
      backgroundColor="$surfaceWhiteThemed"
      shadowColor="$primary"
      shadowOpacity={0.1}
      shadowRadius={12}
      shadowOffset={{ width: 0, height: 4 }}
      elevation={3}
      overflow="visible"
      alignItems="center"
      gap={16}
    >
      <Stack width={66} alignItems="flex-start" aria-hidden>
        <Stack
          width={60}
          height={60}
          borderRadius={16}
          backgroundColor="$mobileIconSurface"
          $theme-dark={darkFrame}
          alignItems="center"
          justifyContent="center"
        >
          <Camera size={26} color="$actionTextThemed" />
        </Stack>
        <Stack
          width={28}
          height={28}
          alignSelf="flex-end"
          marginTop={-22}
          borderRadius="$circle"
          borderWidth={2}
          borderColor="$surfaceWhiteThemed"
          backgroundColor="$operationsWarningSurfaceThemed"
          $theme-dark={warningFrame}
          alignItems="center"
          justifyContent="center"
        >
          <LockKeyhole size={14} color="$actionWarningTextThemed" />
        </Stack>
      </Stack>
      <Stack gap={6} alignItems="center" width="100%">
        <Text
          accessibilityRole="header"
          fontSize={16}
          lineHeight={22}
          fontWeight="700"
          textAlign="center"
          color="$mobileTextPrimary"
        >
          {t('Cần quyền truy cập Camera')}
        </Text>
        <Text fontSize={14} lineHeight={20} textAlign="center" color="$mobileTextSecondary">
          {t('Cho phép ứng dụng sử dụng Camera để quét mã QR khai báo lưu trú của khách khi làm thủ tục nhận phòng.')}
        </Text>
      </Stack>
      <Stack gap={10} width="100%">
        <Button onPress={onRequest}>
          {canAskAgain ? (
            <Camera size={16} color="$primaryForeground" />
          ) : (
            <Settings size={16} color="$primaryForeground" />
          )}
          {canAskAgain ? t('Cho phép dùng camera') : t('Mở cài đặt cấp quyền')}
        </Button>
        {!canAskAgain && (
          <Text fontSize={14} lineHeight={20} textAlign="center" color="$mobileTextSecondary">
            {t('Cài đặt > Ứng dụng > Bật quyền Camera')}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
