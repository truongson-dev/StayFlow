import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ContentDialog } from '@di/ui/option-dialog.native';
import { Button, LoadingSkeleton, QrImage, Stack, Text, ToastNotice } from '@di/ui';
import type { GuestQrHandOver } from '@repo/entities/notification';
import {
  generateReservationQrMutationOptions,
  type GenerateReservationQrDependencies,
} from '@repo/features/generate-reservation-qr';
import { useMobileText } from '../../../shared/lib';
import { guestQrStayEnded } from '../lib/stay-ended';

/**
 * Hands a just-checked-in stay's guest QR over on the staff member's phone. The QR is issued with the staff session
 * when the dialog opens (re-issuing does not revoke the desk receipt's QR) and lives only in this dialog; the caller
 * keys it by stay and unmounts it in the background. A walk-in steps through its rooms with [Tiếp], the last with [Xong].
 * A stay that ended before the hand-over (checked out, moved) has no QR to give: the step is answered silently (CI-08).
 */
export function GuestQrDialog({
  handOver,
  dependencies,
  last,
  pending,
  error,
  onDone,
  onClose,
}: {
  handOver: GuestQrHandOver;
  dependencies: Omit<GenerateReservationQrDependencies, 'reservationId'>;
  /** No other hand-over follows, so the step closes with [Xong]. */
  last: boolean;
  /** The hand-over is being marked read. */
  pending: boolean;
  error: unknown;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t, errorText, formatDateTime } = useMobileText();
  const issue = useMutation(
    generateReservationQrMutationOptions({ ...dependencies, reservationId: handOver.reservationId }),
  );
  const { mutate } = issue;
  useEffect(() => mutate(), [mutate]);
  const ended = issue.isError && guestQrStayEnded(issue.error);
  const answer = useRef(onDone);
  answer.current = onDone;
  useEffect(() => {
    if (ended) answer.current();
  }, [ended]);
  const credential = issue.data;
  return (
    <ContentDialog
      title={t('Mã QR dành cho khách')}
      onClose={() => {
        if (!pending) onClose();
      }}
      footer={
        <Button disabled={pending} onPress={onDone}>
          {last ? t('Xong') : t('Tiếp')}
        </Button>
      }
    >
      <Stack gap={10}>
        {credential ? (
          <Stack
            width="100%"
            maxWidth={280}
            alignSelf="center"
            alignItems="center"
            justifyContent="center"
            backgroundColor="white"
            padding={14}
          >
            <QrImage value={credential.guestUrl} size={240} label={t('Mã QR truy cập dịch vụ cho khách')} />
          </Stack>
        ) : issue.isError && !ended ? (
          <Stack gap={8}>
            <ToastNotice tone="error" eventKey={issue.error}>
              {errorText(issue.error)}
            </ToastNotice>
            <Button intent="outline" onPress={() => mutate()}>
              {t('Thử lại')}
            </Button>
          </Stack>
        ) : (
          <LoadingSkeleton variant="detail" rows={1} accessibilityLabel={t('Đang tạo mã…')} />
        )}
        <Text variant="subtitle" fontWeight="600" textAlign="center">
          {t('Phòng {0}', handOver.roomCode)}
        </Text>
        {handOver.guestName && <Text textAlign="center">{handOver.guestName}</Text>}
        {credential && (
          <Text color="$muted" textAlign="center">
            {t('Dùng được đến {0}', formatDateTime(credential.expiresAt))}
          </Text>
        )}
        {error !== null && (
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
        )}
      </Stack>
    </ContentDialog>
  );
}
