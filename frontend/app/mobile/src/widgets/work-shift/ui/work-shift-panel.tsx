import { cloneElement, isValidElement, useEffect, useState, type ComponentProps } from 'react';
import { MobileDialog as ContentDialog } from '../../../shared/ui';
import { useMutation } from '@tanstack/react-query';
import { ToastNotice, Button, Card, Clock, LogOut, OnboardingAnchor, Play, Stack, Text, XStack } from '@di/ui';
import type { CurrentWorkShiftView } from '@repo/entities/staff';
import { startWorkShiftMutationOptions, type StartWorkShiftDependencies } from '@repo/features/start-work-shift';
import { mobileDarkCardFrame, useMobileIconFrame, useMobileText } from '../../../shared/lib';
import { MobileWorkShiftCard } from './mobile-work-shift-card';

export function WorkShiftPanel({
  duty,
  dependencies,
  onEnd,
  compact = false,
}: {
  compact?: boolean;
  duty: CurrentWorkShiftView;
  dependencies: StartWorkShiftDependencies;
  onEnd: () => void;
}) {
  const { t, formatClock, errorText } = useMobileText();
  const { darkFrame } = useMobileIconFrame();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (duty.onDuty) setOpen(false);
  }, [duty.onDuty]);
  const start = useMutation(startWorkShiftMutationOptions(dependencies));
  const error = start.error ?? duty.error;
  const card = (
    <MobileWorkShiftCard
      appearance="plain"
      title={duty.onDuty ? t('Đang trong ca làm việc') : t('Bắt đầu ca')}
      description={
        duty.onDuty
          ? t('Kết ca không đăng xuất. Bạn có thể bắt đầu ca mới mà không nhập lại OTP.')
          : t('Bắt đầu ca để truy cập công việc, trò chuyện và bộ đàm.')
      }
      detail={
        duty.shift
          ? t('Ca làm: {0} – {1}', formatClock(duty.shift.startedAt), formatClock(duty.shift.expectedEndAt))
          : undefined
      }
      active={duty.onDuty}
      loading={duty.isPending}
      busy={start.isPending}
      choices={(duty.data?.durationOptions ?? []).map((value) => ({ value, label: t('{0} giờ', value) }))}
      selectedLabel={t('Chọn thời lượng ca làm')}
      startLabel={start.isPending ? t('Đang bắt đầu ca…') : t('Bắt đầu ca')}
      endLabel={t('Kết ca')}
      retryLabel={t('Thử lại')}
      loadingLabel={t('Đang tải ca làm việc…')}
      error={
        error ? (
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
        ) : undefined
      }
      renderActions={(action) =>
        isValidElement<ComponentProps<typeof Button>>(action)
          ? cloneElement(action, { gap: 6 }, <Play size={16} color="$primaryForeground" />, action.props.children)
          : action
      }
      customDuration={duty.data?.customDuration ?? undefined}
      onStartCustom={(durationMinutes) => start.mutate({ durationMinutes })}
      onStart={(durationHours) => start.mutate({ durationHours })}
      onEnd={onEnd}
      onRetry={() => {
        start.reset();
        void duty.refetch();
      }}
    />
  );
  if (!compact) {
    return (
      <OnboardingAnchor id="mobile:shift-control" width="100%">
        <Card
          padding={20}
          gap={20}
          borderRadius={20}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          backgroundColor="$surfaceWhiteThemed"
          shadowOpacity={0}
          elevation={0}
          $theme-dark={mobileDarkCardFrame}
        >
          <XStack alignItems="flex-start" gap={12}>
            <Stack
              width={36}
              height={36}
              borderRadius={12}
              borderWidth={1}
              borderColor="$mobileBorderSelected"
              backgroundColor="$mobileIconSurface"
              alignItems="center"
              justifyContent="center"
              flexShrink={0}
              $theme-dark={darkFrame}
            >
              <Clock size={20} color="$actionTextThemed" />
            </Stack>
            <Stack flex={1} minWidth={0} gap={3}>
              <Text fontSize={16} lineHeight={22} fontWeight="bold" color="$mobileTextPrimary">
                {t('Bắt đầu ca')}
              </Text>
              <Text fontSize={14} lineHeight={20} color="$mobileTextSecondary">
                {t('Bắt đầu ca để truy cập công việc, trò chuyện và bộ đàm.')}
              </Text>
            </Stack>
          </XStack>
          {card}
        </Card>
      </OnboardingAnchor>
    );
  }
  return (
    <OnboardingAnchor id="mobile:shift-control" width="100%">
      <Card
        paddingHorizontal="$md"
        paddingVertical={12}
        borderRadius={16}
        borderWidth={0}
        backgroundColor="$surfaceWhiteThemed"
        shadowOpacity={0}
        elevation={0}
      >
        <XStack alignItems="center" gap={10}>
          <Stack
            width={36}
            height={36}
            borderRadius={12}
            backgroundColor="$mobileIconSurface"
            alignItems="center"
            justifyContent="center"
            flexShrink={0}
            $theme-dark={darkFrame}
          >
            <Clock size={20} color="$actionTextThemed" />
          </Stack>
          <Stack flex={1} minWidth={0} gap={3}>
            <Text fontSize={13} lineHeight={18} fontWeight="bold" color="$mobileTextPrimary">
              {duty.isPending
                ? t('Đang tải ca làm việc…')
                : duty.onDuty
                  ? t('Đang trong ca làm việc')
                  : t('Bạn đang ngoài ca')}
            </Text>
            {duty.shift && (
              <Text fontSize={12} lineHeight={18} fontWeight="400" color="$mobileTextSecondary">
                {formatClock(duty.shift.startedAt)} – {formatClock(duty.shift.expectedEndAt)}
              </Text>
            )}
          </Stack>
          <Button
            intent={duty.onDuty ? 'danger' : 'secondary'}
            height={duty.onDuty ? 34 : 44}
            minHeight={duty.onDuty ? 34 : 44}
            minWidth={duty.onDuty ? 104 : undefined}
            paddingHorizontal={duty.onDuty ? 16 : 12}
            paddingVertical={0}
            hitSlop={duty.onDuty ? 6 : 4}
            gap={6}
            borderRadius="$radius.circle"
            borderColor="transparent"
            backgroundColor={duty.onDuty ? '$feedCount' : '$mobileIconSurface'}
            color={duty.onDuty ? '$surfaceWhite' : '$actionTextThemed'}
            fontSize={13}
            fontWeight="bold"
            justifyContent="center"
            alignItems="center"
            flexShrink={0}
            disabled={duty.isPending || start.isPending}
            onPress={
              duty.onDuty
                ? onEnd
                : () => {
                    start.reset();
                    setOpen(true);
                  }
            }
          >
            {duty.onDuty ? (
              <>
                <LogOut size={16} color="$surfaceWhite" />
                <Text
                  fontSize={13}
                  lineHeight={16}
                  fontWeight="bold"
                  color="$surfaceWhite"
                  textAlign="center"
                  style={{ includeFontPadding: false }}
                >
                  {t('Kết ca')}
                </Text>
              </>
            ) : (
              <>
                <Play size={16} color="$actionTextThemed" />
                {t('Bắt đầu ca')}
              </>
            )}
          </Button>
        </XStack>
        {open && (
          <ContentDialog
            title={t('Bắt đầu ca')}
            closeLabel={t('Đóng')}
            onClose={() => {
              if (!start.isPending) setOpen(false);
            }}
          >
            {card}
          </ContentDialog>
        )}
      </Card>
    </OnboardingAnchor>
  );
}
