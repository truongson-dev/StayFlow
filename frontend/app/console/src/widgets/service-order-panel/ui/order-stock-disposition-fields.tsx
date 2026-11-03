import { FieldGroup, FormField, FormSection, Input, Text, XStack, YStack } from '@di/ui';
import type { RemovedOrderGood, StockDispositionDraft } from '@repo/features/update-service-order';
import { useConsoleText } from '@/shared/i18n';

export function OrderStockDispositionFields({
  items,
  draft,
  onChange,
  reason,
  onReason,
  busy,
}: {
  items: readonly RemovedOrderGood[];
  draft: StockDispositionDraft;
  onChange: (value: StockDispositionDraft) => void;
  reason?: string;
  onReason?: (value: string) => void;
  busy: boolean;
}) {
  const { t } = useConsoleText();
  if (!items.length) return null;
  // `stock` and `reason` are the surrounding form's fields (`stockFieldErrors`).
  return (
    <FieldGroup name="stock" label={t('Hàng đã phục vụ được xử lý thế nào?')}>
      <FormSection title={t('Hàng đã phục vụ được xử lý thế nào?')}>
        <Text>
          {t(
            'Chỉ hàng thực nhận lại, còn sử dụng được mới tăng tồn kho. Hàng đã dùng hoặc hao hụt không nhập lại kho.',
          )}
        </Text>
        {items.map((item) => (
          <YStack key={item.itemId} gap={8}>
            <Text fontWeight="600">
              {item.name} · {t('Số lượng giảm: {0}', item.qty)}
            </Text>
            <XStack gap={12} flexWrap="wrap">
              {(
                [
                  ['returnedQty', 'Thực trả kho'],
                  ['consumedQty', 'Đã dùng / không thu hồi'],
                  ['wastedQty', 'Hao hụt / hỏng'],
                ] as const
              ).map(([key, label]) => (
                <YStack key={key} flexGrow={1} flexBasis={140} gap={4}>
                  <Text fontSize={13}>{t(label)}</Text>
                  <Input
                    aria-label={`${item.name} — ${t(label)}`}
                    value={draft[item.itemId]?.[key] ?? ''}
                    disabled={busy}
                    inputMode="numeric"
                    onChangeText={(value) =>
                      onChange({
                        ...draft,
                        [item.itemId]: {
                          returnedQty: '',
                          consumedQty: '',
                          wastedQty: '',
                          ...draft[item.itemId],
                          [key]: value,
                        },
                      })
                    }
                  />
                </YStack>
              ))}
            </XStack>
          </YStack>
        ))}
        <Text fontSize={12}>{t('Nhập cả ba số, dùng 0 nếu không có. Tổng phải bằng số lượng giảm.')}</Text>
        {onReason && (
          <FormField
            label={t('Lý do xử lý hàng')}
            name="reason"
            required
            multiline
            disabled={busy}
            initialValue={reason ?? ''}
            onChange={onReason}
          />
        )}
      </FormSection>
    </FieldGroup>
  );
}
