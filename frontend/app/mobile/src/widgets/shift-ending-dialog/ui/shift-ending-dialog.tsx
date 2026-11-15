import { ContentDialog } from '@di/ui/option-dialog.native';
import { Button, Stack, Text, ToastNotice, XStack } from '@di/ui';
import { SHIFT_EXTENSION_MINUTES } from '@repo/features/extend-work-shift';
import { markText, useMobileText } from '../../../shared/lib';

export type ShiftExtensionMinutes = (typeof SHIFT_EXTENSION_MINUTES)[number];
/** The pending answer, so only that button shows progress. */
export type ShiftEndingAnswer = 'release' | ShiftExtensionMinutes;

const extensionLabels: Record<ShiftExtensionMinutes, string> = {
  30: markText('+30 phút'),
  60: markText('+1 giờ'),
  120: markText('+2 giờ'),
};

/** Shift-end prompt for a staff member still holding tasks: give them back, or work overtime. */
export function ShiftEndingDialog({
  expectedEndAt,
  heldCount,
  pending,
  error,
  onRelease,
  onExtend,
  onClose,
}: {
  expectedEndAt: string;
  heldCount: number;
  pending: ShiftEndingAnswer | null;
  error: unknown;
  onRelease: () => void;
  onExtend: (minutes: ShiftExtensionMinutes) => void;
  onClose: () => void;
}) {
  const { t, errorText, formatClock } = useMobileText();
  const busy = pending !== null;
  const end = formatClock(expectedEndAt);
  return (
    <ContentDialog
      title={t('Ca làm sắp kết thúc')}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <Stack gap={8}>
          <XStack gap={8}>
            {SHIFT_EXTENSION_MINUTES.map((minutes) => (
              <Button
                key={minutes}
                flex={1}
                intent="outline"
                disabled={busy}
                aria-label={t('Tăng ca {0}', t(extensionLabels[minutes]))}
                onPress={() => onExtend(minutes)}
              >
                {pending === minutes ? t('Đang tăng ca…') : t(extensionLabels[minutes])}
              </Button>
            ))}
          </XStack>
          <Button intent="danger" disabled={busy} onPress={onRelease}>
            {pending === 'release' ? t('Đang trả việc…') : t('Trả hết việc')}
          </Button>
        </Stack>
      }
    >
      <Stack gap={10}>
        <Text>{t('Ca của bạn kết thúc lúc {0}. Bạn còn {1} việc chưa xong.', end, heldCount)}</Text>
        <Text color="$muted" fontSize={14}>
          {t(
            'Tăng ca để làm tiếp, hoặc trả hết việc để người khác nhận. Nếu không trả lời, việc sẽ tự trả về khi hết ca.',
          )}
        </Text>
        {error !== null && (
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
        )}
      </Stack>
    </ContentDialog>
  );
}
