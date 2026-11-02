import { useId, useState } from 'react';
import { Button, Field, FormGrid, Input, Plus, Text, Trash2, ChevronDown, XStack, YStack } from '@di/ui';
import { ChoiceField } from '@di/ui/desktop.web';
import { checkoutChargeLineSchema, type ChargeLineDraft } from '@repo/entities/booking';
import { useConsoleText } from '@/shared/i18n';
import { newIdempotencyKey } from '@/shared/lib';

/** Explicit replacement only. Not opening this editor leaves all previously recorded extras untouched. */
export function CheckoutExtrasFields({
  lines,
  disabled,
  rooms = [],
  onChange,
}: {
  lines: ChargeLineDraft[];
  disabled: boolean;
  /** Offered per line only when a booking has several rooms: one room needs no question. */
  rooms?: readonly { value: string; label: string }[];
  onChange: (value: ChargeLineDraft[]) => void;
}) {
  const { t } = useConsoleText();
  const taxId = useId();
  const [touchedQuantities, setTouchedQuantities] = useState<ReadonlySet<string>>(new Set());
  const [addedKey, setAddedKey] = useState<string>();
  const [removed, setRemoved] = useState<{ line: ChargeLineDraft; index: number }>();
  const [taxEditor, setTaxEditor] = useState<string>();
  const change = (key: string, values: Partial<ChargeLineDraft>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...values } : line)));
  return (
    <YStack gap={16}>
      {lines.map((line, index) => (
        <YStack key={line.key} gap={12} paddingBottom={16} borderBottomWidth={1} borderColor="$borderColor">
          <XStack alignItems="center" justifyContent="space-between" gap={12}>
            <Text fontSize={13} fontWeight="600" muted>
              {t('Khoản phí {0}', index + 1)}
            </Text>
            <Button
              intent="link"
              aria-label={t('Xóa khoản phí {0}', index + 1)}
              disabled={disabled}
              onPress={() => {
                setRemoved({ line, index });
                if (taxEditor === line.key) setTaxEditor(undefined);
                onChange(lines.filter((item) => item.key !== line.key));
              }}
            >
              <Trash2 size={14} />
              {t('Xóa')}
            </Button>
          </XStack>
          <Field label={t('Tên khoản phí')} required>
            {({ id }) => (
              <Input
                id={id}
                value={line.description}
                autoFocus={line.key === addedKey}
                placeholder={t('Ví dụ: Bồi thường đồ dùng hỏng')}
                maxLength={300}
                disabled={disabled}
                onChangeText={(description) => change(line.key, { description })}
              />
            )}
          </Field>
          {rooms.length > 1 && (
            <ChoiceField
              label={t('Phòng')}
              required
              value={line.bookingRoomId ?? ''}
              disabled={disabled}
              options={rooms.map((room) => ({ value: room.value, label: room.label }))}
              onValueChange={(bookingRoomId) => change(line.key, { bookingRoomId })}
            />
          )}
          <FormGrid columns={2} minColumnWidth={120} gap={12}>
            <Field
              label={t('Số lượng')}
              required
              error={
                touchedQuantities.has(line.key) &&
                !checkoutChargeLineSchema.shape.quantity.safeParse(Number(line.quantity)).success
                  ? t('Số lượng phải là số nguyên từ 1 đến 10.000.')
                  : undefined
              }
            >
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  onBlur={() => setTouchedQuantities(new Set([...touchedQuantities, line.key]))}
                  value={line.quantity}
                  inputMode="numeric"
                  disabled={disabled}
                  onChangeText={(quantity) => change(line.key, { quantity })}
                />
              )}
            </Field>
            <Field label={t('Đơn giá (đ) · chưa VAT')} required>
              {({ id }) => (
                <Input
                  id={id}
                  value={line.unitAmount}
                  placeholder="0"
                  inputMode="numeric"
                  disabled={disabled}
                  onChangeText={(unitAmount) => change(line.key, { unitAmount })}
                />
              )}
            </Field>
          </FormGrid>
          <Button
            intent="link"
            alignSelf="flex-start"
            aria-expanded={taxEditor === line.key}
            aria-controls={taxEditor === line.key ? `${taxId}-${line.key}` : undefined}
            disabled={disabled}
            onPress={() => setTaxEditor(taxEditor === line.key ? undefined : line.key)}
          >
            {t(
              'VAT: {0}',
              t(line.vat === 'NONE' ? 'Không VAT' : line.vat === 'FULL_RATE' ? 'Thuế suất đầy đủ' : 'Theo khách sạn'),
            )}
            <ChevronDown size={14} />
          </Button>
          {taxEditor === line.key && (
            <YStack id={`${taxId}-${line.key}`}>
              <ChoiceField
                label={t('Thuế VAT')}
                value={line.vat}
                disabled={disabled}
                options={[
                  { value: 'HOTEL_RATE', label: t('Theo khách sạn') },
                  { value: 'FULL_RATE', label: t('Thuế suất đầy đủ') },
                  { value: 'NONE', label: t('Không VAT') },
                ]}
                onValueChange={(vat) => change(line.key, { vat })}
              />
            </YStack>
          )}
        </YStack>
      ))}
      {removed && (
        <XStack gap={12} alignItems="center" justifyContent="space-between" flexWrap="wrap">
          <Text role="status" muted fontSize={12}>
            {t('Đã xóa khoản phí {0}.', removed.index + 1)}
          </Text>
          <Button
            intent="link"
            disabled={disabled || lines.length >= 50}
            onPress={() => {
              const next = [...lines];
              next.splice(Math.min(removed.index, next.length), 0, removed.line);
              onChange(next);
              setAddedKey(removed.line.key);
              setRemoved(undefined);
            }}
          >
            {t('Hoàn tác')}
          </Button>
        </XStack>
      )}
      {lines.length === 0 && (
        <Text muted fontSize={13}>
          {t('Thêm khoản phí hoặc chọn “Không có phí”.')}
        </Text>
      )}
      <Button
        intent="link"
        alignSelf="flex-start"
        disabled={disabled || lines.length >= 50}
        onPress={() => {
          const key = newIdempotencyKey();
          setAddedKey(key);
          onChange([...lines, { key, description: '', quantity: '1', unitAmount: '', vat: 'HOTEL_RATE' }]);
        }}
      >
        <Plus size={16} />
        {t('Thêm khoản phí')}
      </Button>
    </YStack>
  );
}
