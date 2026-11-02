import type { UseQueryResult } from '@tanstack/react-query';
import {
  Button,
  ChoicePicker,
  Field,
  FormScope,
  FormSection,
  LoadFailedState,
  MoneyInput,
  Text,
  XStack,
  YStack,
  groupMoneyDraft,
} from '@di/ui';
import { bookingDepositTotal, roomDeposit } from '@repo/entities/configuration';
import type { RoomType } from '@repo/entities/property';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { paymentMethodLabels } from '@/shared/lib';
import type { BookingQuote } from '../model/use-booking-quote';
import { DEPOSIT_METHODS, type BookingDepositDraft } from '../model/use-booking-deposit';

/** A room row keeps three aligned columns while these fit; on a phone the two amounts move under the room name. */
const ROOM_NAME_MIN_WIDTH = 120;
const ROOM_MONEY_WIDTH = 272;

/** Smallest width of a part of the bar: its label and a 10-digit amount stay whole however small its share. */
const BAR_PART_MIN_WIDTH = 136;

/**
 * "Tiền cọc" of the new-booking drawer, after "Thông tin giá": the hotel's suggestion, worked out room by room for a
 * group, what the desk takes today and how, and a bar of the whole bill split into today's deposit and the rest. It
 * only informs: nothing here blocks the booking, and a blank amount means no deposit.
 */
export function DepositSection({
  deposit,
  price,
  types,
  busy,
}: {
  deposit: BookingDepositDraft;
  price: BookingQuote;
  types: Pick<UseQueryResult<RoomType[]>, 'data'>;
  busy: boolean;
}) {
  const { t, intl } = useConsoleText();
  const money = (amount: number) => formatMoney(amount, intl);
  const { percent } = deposit;
  if (deposit.loadFailed)
    return (
      <FormSection title={t('Tiền cọc')}>
        <LoadFailedState message={t('Chưa tải được chính sách tiền cọc.')} onRetry={deposit.reload} />
      </FormSection>
    );
  if (percent === null) return null;
  const quote = price.loaded ? price.quote.data : undefined;
  const suggestion = quote ? bookingDepositTotal(quote.rooms, percent) : 0;
  const total = quote?.totalWithVat ?? 0;
  const taken = total > 0 ? Math.min(deposit.money / total, 1) : 0;
  return (
    <FormSection title={t('Tiền cọc')}>
      {quote && suggestion > 0 && (
        <YStack gap={8}>
          <XStack alignItems="center" justifyContent="space-between" gap={12} flexWrap="wrap">
            <Text>{t('Gợi ý: {0}% tiền phòng = {1}', percent, money(suggestion))}</Text>
            <Button
              intent="outline"
              compactAction
              disabled={busy}
              onPress={() => deposit.setAmount(groupMoneyDraft(String(suggestion), intl))}
            >
              {t('Dùng số này')}
            </Button>
          </XStack>
          {quote.rooms.length > 1 && (
            <YStack gap={4}>
              {quote.rooms.map((room, index) => (
                <XStack key={index} columnGap={16} flexWrap="wrap">
                  <Text muted fontSize={13} flex={1} minWidth={ROOM_NAME_MIN_WIDTH}>
                    {types.data?.find((type) => type.id === room.roomTypeId)?.name ?? t('Phòng {0}', index + 1)}
                  </Text>
                  <XStack
                    flexGrow={1}
                    flexBasis={ROOM_MONEY_WIDTH}
                    columnGap={16}
                    flexWrap="wrap"
                    justifyContent="space-between"
                  >
                    <Text muted fontSize={13}>
                      {t('{0} tiền phòng', money(room.roomTotal))}
                    </Text>
                    <Text muted fontSize={13}>
                      {t('cọc {0}', money(roomDeposit(room.roomTotal, percent)))}
                    </Text>
                  </XStack>
                </XStack>
              ))}
            </YStack>
          )}
        </YStack>
      )}
      <FormScope form={deposit.form}>
        <Field label={t('Số tiền cọc')} name="amount">
          {({ id, describedBy, invalid }) => (
            <MoneyInput
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              appearance="desktop"
              locale={intl}
              value={deposit.amount}
              onChangeText={deposit.setAmount}
              disabled={busy}
            />
          )}
        </Field>
      </FormScope>
      <XStack alignItems="center" gap={12} flexWrap="wrap">
        <Text>{t('Thu bằng')}</Text>
        <ChoicePicker
          label={t('Thu bằng')}
          value={deposit.method}
          disabled={busy}
          options={DEPOSIT_METHODS.map((value) => ({ value, label: t(paymentMethodLabels[value] ?? value) }))}
          onValueChange={deposit.setMethod}
        />
      </XStack>
      {quote && (
        <XStack borderRadius={10} overflow="hidden">
          <YStack
            flexGrow={taken}
            flexBasis={0}
            minWidth={BAR_PART_MIN_WIDTH}
            gap={2}
            padding={12}
            backgroundColor="$primary"
          >
            <Text fontSize={13} color="$primaryForeground">
              {t('Cọc hôm nay')}
            </Text>
            <Text fontWeight="600" color="$primaryForeground">
              {money(deposit.money)}
            </Text>
          </YStack>
          <YStack
            flexGrow={1 - taken}
            flexBasis={0}
            minWidth={BAR_PART_MIN_WIDTH}
            gap={2}
            padding={12}
            backgroundColor="$operationsSurfacePaleThemed"
          >
            <Text fontSize={13} muted>
              {t('Còn lại')}
            </Text>
            <Text fontWeight="600">{money(Math.max(total - deposit.money, 0))}</Text>
          </YStack>
        </XStack>
      )}
      <Text muted fontSize={13}>
        {t('Không bắt buộc. Để trống nếu khách chưa cọc, có thể thu sau.')}
      </Text>
    </FormSection>
  );
}
