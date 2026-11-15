import { useEffect, useState } from 'react';
import {
  CountdownRing,
  ToastNotice,
  Button,
  Card,
  CircleAlert,
  Clock,
  LogOut,
  Spinner,
  Stack,
  Text,
  XStack,
} from '@di/ui';
import { formatWorkShiftRemaining, workShiftElapsedShare, type WorkShift } from '@repo/entities/staff';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

export function EndShiftPage({
  shift,
  getRemainingMs,
  busy,
  error,
  onConfirm,
  onBack,
}: {
  shift: WorkShift | null;
  /** Server-clock based; read on every repaint so the ring follows the real shift. */
  getRemainingMs: () => number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const { t, formatClock } = useMobileText();
  const [, tick] = useState(0);
  // Repaint only; the duty hook still owns the shift and its expiry.
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const remainingMs = getRemainingMs();
  const remaining = formatWorkShiftRemaining(remainingMs);
  const [hours = '0', minutes = '0'] = remaining.split(':');
  return (
    <Stack padding={16} paddingHorizontal="$lg" gap={16} flexGrow={1}>
      {/* The screen header already reads "Kết thúc ca làm"; a hero repeating it is gone (R7-android-20). */}
      <Card
        paddingTop={32}
        paddingHorizontal={24}
        paddingBottom={24}
        gap={20}
        borderRadius={24}
        borderWidth={1}
        borderColor="$operationsBorderThemed"
        backgroundColor="$surfaceWhiteThemed"
        shadowOpacity={0}
        elevation={0}
        $theme-dark={mobileDarkCardFrame}
      >
        <CountdownRing
          remaining={remaining}
          progress={shift ? 1 - workShiftElapsedShare(shift, remainingMs) : 0}
          label={t('Còn {0} giờ {1} phút', Number(hours), Number(minutes))}
          accessibleLabel={t('Ca còn {0}', remaining)}
        />
        {shift && (
          <XStack
            alignSelf="center"
            alignItems="center"
            gap={6}
            paddingHorizontal={12}
            paddingVertical={6}
            borderRadius="$radius.circle"
            borderWidth={1}
            borderColor="$operationsBorderThemed"
            backgroundColor="$operationsFieldSurfaceThemed"
          >
            <Clock size={14} color="$actionTextThemed" />
            <Text flexShrink={1} fontSize={12} lineHeight={18} fontWeight="500" color="$mobileTextSecondary">
              {t('Ca làm: {0} – {1}', formatClock(shift.startedAt), formatClock(shift.expectedEndAt))}
            </Text>
          </XStack>
        )}
        <Text fontSize={14} lineHeight={22} textAlign="center" color="$mobileTextPrimary">
          {t('Ca làm sẽ được đóng và bộ đàm ngắt kết nối. Bạn vẫn đăng nhập và xem được dữ liệu theo quyền.')}
        </Text>
        <XStack
          gap={10}
          padding={12}
          alignItems="flex-start"
          borderRadius={16}
          borderWidth={1}
          borderColor="$orange5"
          backgroundColor="$operationsWarningSurfaceThemed"
        >
          <Stack
            width={24}
            height={24}
            borderRadius={12}
            backgroundColor="$mobileWarningSurface"
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
            aria-hidden
          >
            <CircleAlert size={14} color="$actionWarningTextThemed" />
          </Stack>
          <Text flex={1} minWidth={0} fontSize={13} lineHeight={20} color="$actionWarningTextThemed">
            {t('Kiểm tra các công việc đang thực hiện trước khi kết thúc ca.')}
          </Text>
        </XStack>
      </Card>
      {error && <ToastNotice tone="error">{error}</ToastNotice>}
      <Button
        intent="danger"
        height={48}
        minHeight={48}
        paddingVertical={0}
        backgroundColor="$feedCount"
        borderColor="transparent"
        color="$surfaceWhite"
        justifyContent="center"
        alignItems="center"
        disabled={busy}
        onPress={onConfirm}
      >
        {busy ? <Spinner color="$surfaceWhite" /> : <LogOut size={18} color="$surfaceWhite" />}
        <Text
          fontSize={15}
          lineHeight={18}
          fontWeight="bold"
          color="$surfaceWhite"
          textAlign="center"
          style={{ includeFontPadding: false }}
        >
          {busy ? t('Đang kết thúc ca…') : t('Xác nhận kết thúc ca')}
        </Text>
      </Button>
      <Button intent="ghost" disabled={busy} onPress={onBack}>
        {t('Tiếp tục làm việc')}
      </Button>
    </Stack>
  );
}
