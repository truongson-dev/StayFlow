import { ChoicePicker, Text, YStack } from '@di/ui';
import { minutesLabel, type EarlySurchargeChoiceValue, type EarlySurchargeDue } from '@repo/entities/booking';
import { formatUiMoney, translateMessage, translateUi } from '@/shared/lib';

interface Props {
  due: EarlySurchargeDue;
  /** `billing.folio.read`: only a folio reader may waive the surcharge (decision I9); otherwise it applies. */
  canWaive: boolean;
  value: EarlySurchargeChoiceValue;
  /** The standard check-in time and how many minutes early the guest is, when the quote or the 409 states them. */
  scheduled?: { time: string; minutes: number } | null;
  onValueChange: (value: 'apply' | 'skip') => void;
}

/**
 * B34: an early check-in surcharge `stay.surcharge` does not auto-apply waits for the desk, like late check-out:
 * apply it or waive it before the room is checked in.
 */
export function EarlySurchargeChoice({ due, canWaive, value, scheduled, onValueChange }: Props) {
  return (
    <YStack gap={6}>
      <Text fontSize={13}>
        {due.amount === null
          ? translateUi('Có phụ thu nhận phòng sớm.')
          : translateUi('Nhận phòng sớm: phụ thu {0}.', formatUiMoney(due.amount))}
      </Text>
      {scheduled && scheduled.minutes > 0 && (
        <Text muted fontSize={12}>
          {translateUi(
            'Giờ nhận phòng tiêu chuẩn {0}, khách đến sớm {1}.',
            scheduled.time,
            translateMessage(minutesLabel(scheduled.minutes)),
          )}
        </Text>
      )}
      {canWaive && (
        <ChoicePicker
          label={translateUi('Phụ thu nhận sớm')}
          value={value ?? ''}
          options={[
            { value: 'apply', label: translateUi('Tính phụ thu') },
            { value: 'skip', label: translateUi('Miễn phụ thu') },
          ]}
          onValueChange={onValueChange}
        />
      )}
    </YStack>
  );
}
