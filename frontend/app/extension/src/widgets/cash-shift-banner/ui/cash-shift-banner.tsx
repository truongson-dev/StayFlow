import { useQuery } from '@tanstack/react-query';
import { ToastNotice, Button, LoadFailedState, Text, XStack, YStack } from '@di/ui';
import { cashShiftAttention, currentCashShiftQueryOptions } from '@repo/entities/cash-shift';
import type { HttpClient } from '@repo/shared/api';
import { formatBusinessDate, formatUiMoney, translateUi, useErrorText, useUiLanguage } from '@/shared/lib';

interface Props {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  /** Opens the cash-shift screen; omitted when the reader cannot manage shifts. */
  onManage?: () => void;
}

/**
 * The shift the hotel's cash policy asks for: nothing under `OFF`, a warning when cash cannot be taken yet (no open
 * shift, or yesterday's still open) and a one-line summary of the running shift otherwise.
 */
export function CashShiftBanner({ dependencies: d, onManage }: Props) {
  useUiLanguage();
  const errorText = useErrorText();
  const current = useQuery(currentCashShiftQueryOptions(d.client, d.sessionScope, d.accommodationId));
  if (current.error && !current.data)
    return (
      <>
        <ToastNotice
          tone="error"
          eventKey={current.error}
          action={{ label: translateUi('Thử lại'), onPress: () => void current.refetch() }}
        >
          {errorText(current.error)}
        </ToastNotice>
        <LoadFailedState message={translateUi('Chưa tải được ca thu ngân.')} onRetry={() => void current.refetch()} />
      </>
    );
  if (!current.data || current.data.mode === 'OFF') return null;
  const attention = cashShiftAttention(current.data);
  const shift = current.data.shift;
  const message =
    attention === 'open-required'
      ? translateUi('Chưa mở ca thu ngân. Cần mở ca trước khi thu tiền mặt.')
      : attention === 'overdue' && shift
        ? translateUi(
            'Ca thu ngân ngày {0} chưa đóng. Hãy đóng ca rồi mở ca mới.',
            formatBusinessDate(shift.businessDate),
          )
        : shift
          ? translateUi('Ca {0} · Tiền mặt dự kiến {1}', shift.sequence, formatUiMoney(shift.expectedCash))
          : '';
  return (
    <XStack
      role={attention === 'none' ? 'status' : 'alert'}
      gap={8}
      alignItems="center"
      paddingHorizontal={12}
      paddingVertical={8}
      borderRadius={8}
      borderWidth={1}
      borderColor={attention === 'none' ? '$operationsBorderThemed' : '$operationsDangerTextThemed'}
      backgroundColor={attention === 'none' ? '$operationsInfoSurfaceThemed' : '$background'}
    >
      <YStack flex={1} minWidth={0}>
        <Text
          variant="caption"
          color={attention === 'none' ? '$operationsTextMutedThemed' : '$operationsDangerTextThemed'}
        >
          {message}
        </Text>
      </YStack>
      {onManage && (
        <Button intent="outline" onPress={onManage}>
          {attention === 'open-required'
            ? translateUi('Mở ca')
            : attention === 'overdue'
              ? translateUi('Đóng ca')
              : translateUi('Quản lý ca')}
        </Button>
      )}
    </XStack>
  );
}
