import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, CountdownRing, InfoCallout, Text, WorkShiftCard, XStack, ToastNotice } from '@di/ui';
import { ShiftClockButton } from '@di/ui/shift-clock-button.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { formatWorkShiftRemaining, workShiftElapsedShare, type CurrentWorkShiftView } from '@repo/entities/staff';
import { startWorkShiftMutationOptions, type StartWorkShiftDependencies } from '@repo/features/start-work-shift';
import { zonedTime } from '@repo/shared/lib';
import { requestError } from '../../../shared/lib';
import { useConsoleText } from '../../../shared/i18n';

/** Header presentation only; the existing duty hook and mutations remain authoritative. */
export function WorkShiftPanel({
  duty,
  dependencies,
  stop,
  timeZone,
}: {
  duty: CurrentWorkShiftView;
  dependencies: StartWorkShiftDependencies;
  stop: () => Promise<unknown>;
  /** The hotel's zone, in which the shift window is written. */
  timeZone: string;
}) {
  const { t, message } = useConsoleText();
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  // Repaint the countdown while visible; never advance or end a shift locally.
  useEffect(() => {
    if (!duty.shift) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const visibility = () => {
      clearInterval(timer);
      tick((value) => value + 1);
      if (!document.hidden) timer = setInterval(() => tick((value) => value + 1), 1000);
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [duty.shift?.id]);
  const start = useMutation(startWorkShiftMutationOptions(dependencies));
  const end = useMutation({ mutationFn: stop, retry: false, gcTime: 0, onSuccess: () => setOpen(false) });
  const busy = start.isPending || end.isPending;
  const remaining = duty.getRemainingMs();
  const duration = duty.shift ? Date.parse(duty.shift.expectedEndAt) - Date.parse(duty.shift.startedAt) : 0;
  const progress = duration > 0 ? Math.min(1, Math.max(0, remaining / duration)) : 0;
  const seconds = Math.ceil(remaining / 1000);
  const countdown = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
  const compactCountdown = formatWorkShiftRemaining(remaining);
  const offDuty = !duty.onDuty && !duty.isPending && !duty.isError;
  const actionLabel = t(duty.onDuty ? 'Kết thúc ca làm việc' : 'Bắt đầu ca');
  const statusLabel = duty.isPending
    ? t('Đang tải ca làm việc…')
    : duty.isError
      ? t('Chưa tải được ca làm việc.')
      : duty.onDuty
        ? t('Thời gian ca còn lại: {0}', countdown)
        : t('Bạn đang ngoài ca');
  return (
    <>
      <ShiftClockButton
        active={duty.onDuty}
        offDuty={offDuty}
        remind={!busy}
        progress={progress}
        countdown={compactCountdown}
        label={actionLabel}
        status={statusLabel}
        open={open}
        onPress={() => {
          start.reset();
          end.reset();
          setOpen(true);
        }}
      />
      {open && (
        <ContentDialog
          title={t(duty.onDuty ? 'Kết thúc ca làm việc' : 'Bắt đầu ca')}
          closeLabel={t('Đóng')}
          closePlacement="header"
          closeDisabled={busy}
          maxWidth={duty.onDuty ? 440 : undefined}
          hero={
            duty.onDuty ? (
              <CountdownRing
                remaining={compactCountdown}
                progress={duty.shift ? workShiftElapsedShare(duty.shift, remaining) : 0}
                label={t('còn lại')}
                accessibleLabel={t('Thời gian ca còn lại: {0}', compactCountdown)}
              />
            ) : undefined
          }
          onClose={() => setOpen(false)}
        >
          {duty.onDuty ? (
            <>
              {duty.shift && (
                <Text variant="caption" color="$muted" textAlign="center">
                  {t(
                    'Ca {0} – {1}',
                    zonedTime(duty.shift.startedAt, timeZone),
                    zonedTime(duty.shift.expectedEndAt, timeZone),
                  )}
                </Text>
              )}
              <Text textAlign="center">
                {t('Ca làm sẽ được đóng và bộ đàm ngắt kết nối. Bạn vẫn đăng nhập và xem được dữ liệu theo quyền.')}
              </Text>
              <InfoCallout>{t('Kiểm tra các công việc đang thực hiện trước khi kết thúc ca.')}</InfoCallout>
              {end.error && (
                <ToastNotice tone="error" eventKey={end.error}>
                  {message(requestError(end.error))}
                </ToastNotice>
              )}
              <XStack gap={10} flexWrap="wrap">
                <Button flexGrow={1} flexBasis={150} intent="outline" disabled={busy} onPress={() => setOpen(false)}>
                  {t('Tiếp tục làm việc')}
                </Button>
                <Button flexGrow={1} flexBasis={150} intent="danger" disabled={busy} onPress={() => end.mutate()}>
                  {t(end.isPending ? 'Đang kết thúc ca…' : 'Xác nhận kết thúc ca')}
                </Button>
              </XStack>
            </>
          ) : (
            <WorkShiftCard
              appearance="plain"
              title={t('Bạn đang ngoài ca')}
              description={t('Bạn vẫn xem được thông tin theo quyền. Bắt đầu ca để nhận và xử lý công việc.')}
              active={false}
              loading={duty.isPending}
              busy={busy}
              choices={(duty.data?.durationOptions ?? []).map((value) => ({ value, label: t('{0} giờ', value) }))}
              selectedLabel={t('Chọn thời lượng ca làm')}
              startLabel={t(start.isPending ? 'Đang bắt đầu ca…' : 'Bắt đầu ca')}
              endLabel={t('Kết ca')}
              retryLabel={t('Thử lại')}
              loadingLabel={t('Đang tải ca làm việc…')}
              error={
                start.error || duty.error ? (
                  <ToastNotice tone="error" eventKey={start.error ?? duty.error}>
                    {message(requestError(start.error ?? duty.error))}
                  </ToastNotice>
                ) : undefined
              }
              customDuration={duty.data?.customDuration ?? undefined}
              onStartCustom={(durationMinutes) =>
                start.mutate({ durationMinutes }, { onSuccess: () => setOpen(false) })
              }
              onStart={(durationHours) => start.mutate({ durationHours }, { onSuccess: () => setOpen(false) })}
              onEnd={() => undefined}
              onRetry={() => {
                start.reset();
                void duty.refetch();
              }}
            />
          )}
        </ContentDialog>
      )}
    </>
  );
}
