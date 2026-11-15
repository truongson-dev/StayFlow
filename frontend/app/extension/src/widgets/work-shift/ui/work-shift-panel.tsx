import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, CountdownRing, InfoCallout, Text, WorkShiftCard, XStack, ToastNotice } from '@di/ui';
import { ShiftClockButton } from '@di/ui/shift-clock-button.web';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import { formatWorkShiftRemaining, workShiftElapsedShare, type CurrentWorkShiftView } from '@repo/entities/staff';
import { startWorkShiftMutationOptions, type StartWorkShiftDependencies } from '@repo/features/start-work-shift';
import { zonedTime } from '@repo/shared/lib';
import { translateUi, useUiLanguage, useErrorText, getUiDateLocale } from '../../../shared/lib';
import { useDocumentForeground } from '../../../shared/platform';

export function WorkShiftPanel({
  duty,
  dependencies,
  stop,
  timeZone,
  open,
  onOpenChange,
}: {
  duty: CurrentWorkShiftView;
  dependencies: StartWorkShiftDependencies;
  stop: () => Promise<unknown>;
  /** The hotel's zone, in which the shift window is written. */
  timeZone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useUiLanguage();
  const errorText = useErrorText();
  const [, tick] = useState(0);
  const foreground = useDocumentForeground();
  // Only repaint the server-derived countdown. The staff hook still owns expiry.
  useEffect(() => {
    if (!duty.shift) return;
    tick((value) => value + 1);
    if (!foreground) return;
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [duty.shift?.id, foreground]);
  const start = useMutation(startWorkShiftMutationOptions(dependencies));
  const end = useMutation({
    mutationFn: stop,
    retry: false,
    gcTime: 0,
    onSuccess: async () => {
      await duty.refetch();
      onOpenChange(false);
    },
  });
  const error = start.error ?? duty.error;
  const busy = start.isPending || end.isPending;
  const remainingMs = duty.getRemainingMs();
  const remaining = formatWorkShiftRemaining(remainingMs);
  const durationHours = duty.shift
    ? (Date.parse(duty.shift.expectedEndAt) - Date.parse(duty.shift.startedAt)) / 3600000
    : 0;
  const offDuty = !duty.onDuty && !duty.isPending && !duty.isError;
  const status = duty.isPending
    ? translateUi('Đang tải ca làm việc…')
    : duty.isError
      ? translateUi('Chưa tải được ca làm việc')
      : duty.onDuty
        ? [
            translateUi(
              'Đang trong ca · {0} giờ',
              new Intl.NumberFormat(getUiDateLocale(), { maximumFractionDigits: 1 }).format(durationHours),
            ),
            translateUi('Ca còn {0}', remaining),
          ].join(' · ')
        : translateUi('Bạn đang ngoài ca');
  return (
    <>
      <ShiftClockButton
        active={duty.onDuty}
        offDuty={offDuty}
        remind={!busy}
        progress={durationHours > 0 ? duty.getRemainingMs() / (durationHours * 3600000) : 0}
        countdown={remaining}
        label={translateUi(duty.onDuty ? 'Kết ca' : 'Bắt đầu ca làm việc')}
        status={status}
        open={open}
        disabled={busy}
        onPress={() => {
          start.reset();
          end.reset();
          onOpenChange(true);
        }}
      />
      {open && !duty.onDuty && (
        <ContentDialog
          title={translateUi('Bắt đầu ca')}
          closeLabel={translateUi('Đóng')}
          closePlacement="header"
          closeDisabled={busy}
          onClose={() => {
            if (!busy) onOpenChange(false);
          }}
        >
          <WorkShiftCard
            renderActions={(actions) => <ContentDialogActions>{actions}</ContentDialogActions>}
            appearance="plain"
            title={translateUi(duty.onDuty ? 'Đang trong ca làm việc' : 'Bạn đang ngoài ca')}
            description={translateUi(
              duty.onDuty
                ? 'Kết ca không đăng xuất. Phiên đăng nhập được giữ đến khi bạn đăng xuất.'
                : 'Bắt đầu ca làm việc để thực hiện thao tác nghiệp vụ.',
            )}
            active={duty.onDuty}
            loading={duty.isPending}
            busy={busy}
            choices={(duty.data?.durationOptions ?? []).map((value) => ({
              value,
              label: translateUi('{0} giờ', value),
            }))}
            selectedLabel={translateUi('Chọn thời lượng ca làm')}
            startLabel={translateUi(start.isPending ? 'Đang bắt đầu ca…' : 'Bắt đầu ca')}
            endLabel={translateUi('Kết ca')}
            retryLabel={translateUi('Thử lại')}
            loadingLabel={translateUi('Đang tải ca làm việc…')}
            error={
              error ? (
                <ToastNotice tone="error" eventKey={error}>
                  {errorText(error)}
                </ToastNotice>
              ) : undefined
            }
            customDuration={duty.data?.customDuration ?? undefined}
            onStartCustom={(durationMinutes) =>
              start.mutate({ durationMinutes }, { onSuccess: () => onOpenChange(false) })
            }
            onStart={(durationHours) => start.mutate({ durationHours }, { onSuccess: () => onOpenChange(false) })}
            onEnd={() => {
              end.reset();
              onOpenChange(true);
            }}
            onRetry={() => {
              start.reset();
              void duty.refetch();
            }}
          />
        </ContentDialog>
      )}
      {open && duty.onDuty && (
        <ContentDialog
          title={translateUi('Kết thúc ca làm việc')}
          closeLabel={translateUi('Đóng')}
          closePlacement="header"
          closeDisabled={busy}
          maxWidth={440}
          hero={
            <CountdownRing
              remaining={remaining}
              progress={duty.shift ? workShiftElapsedShare(duty.shift, remainingMs) : 0}
              label={translateUi('còn lại')}
              accessibleLabel={translateUi('Ca còn {0}', remaining)}
            />
          }
          onClose={() => {
            if (!end.isPending) onOpenChange(false);
          }}
        >
          {duty.shift && (
            <Text variant="caption" color="$muted" textAlign="center">
              {translateUi(
                'Ca {0} – {1}',
                zonedTime(duty.shift.startedAt, timeZone),
                zonedTime(duty.shift.expectedEndAt, timeZone),
              )}
            </Text>
          )}
          <Text textAlign="center">
            {translateUi('Ca làm sẽ được đóng và bộ đàm ngắt kết nối. Bắt đầu ca mới để tiếp tục thao tác nghiệp vụ.')}
          </Text>
          <InfoCallout>{translateUi('Kiểm tra các công việc đang thực hiện trước khi kết thúc ca.')}</InfoCallout>
          {end.error && (
            <ToastNotice tone="error" eventKey={end.error}>
              {errorText(end.error)}
            </ToastNotice>
          )}
          <ContentDialogActions>
            <XStack gap={10} flexWrap="wrap">
              <Button
                flexGrow={1}
                flexBasis={150}
                intent="outline"
                disabled={end.isPending}
                onPress={() => onOpenChange(false)}
              >
                {translateUi('Tiếp tục làm việc')}
              </Button>
              <Button
                flexGrow={1}
                flexBasis={150}
                intent="danger"
                disabled={end.isPending}
                onPress={() => end.mutate()}
              >
                {translateUi(end.isPending ? 'Đang kết thúc ca…' : 'Xác nhận kết thúc ca')}
              </Button>
            </XStack>
          </ContentDialogActions>
        </ContentDialog>
      )}
    </>
  );
}
