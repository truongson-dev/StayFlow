import { useState } from 'react';
import {
  ToastNotice,
  Button,
  DateRangeField,
  FieldGroup,
  Form,
  FormField,
  FormGrid,
  Text,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { DesktopOverlayClose, useDraftChanges, ChoiceField, DesktopOverlay, StepperField } from '@di/ui/desktop.web';
import type { Voucher, VoucherType } from '@repo/entities/pricing';
import {
  voucherFieldErrors,
  voucherFieldOrder,
  voucherServerField,
  voucherTermsSchema,
  type VoucherTerms,
} from '@repo/features/manage-voucher';
import { useConsoleText } from '@/shared/i18n';
import { formatDate, requestError, serverFieldError, voucherTypeLabels } from '@/shared/lib';
import { parseMoney, translateFieldErrors } from '@repo/shared/lib';
import { parseVoucherValue, voucherDays, voucherValidity, type BusinessRange } from '../model/pricing-form';

/**
 * Creates or edits a voucher. The code is set once (blank lets the backend generate one); validity covers whole
 * business days of the hotel, or stays open when no range is chosen.
 */
export function VoucherEditor({
  voucher,
  timeZone,
  busy,
  failure,
  onSave,
  onClose,
}: {
  voucher: Voucher | null;
  timeZone: string;
  busy: boolean;
  /** The last refused save; a failure naming a field (a taken code) shows on it, any other as a toast. */
  failure?: unknown;
  onSave: (code: string, terms: VoucherTerms) => void;
  onClose: () => void;
}) {
  const { t, message, intl } = useConsoleText();
  const [code, setCode] = useState(voucher?.code ?? '');
  const [type, setType] = useState<VoucherType>(voucher?.type ?? 'PERCENT');
  const [value, setValue] = useState(String(voucher?.value ?? ''));
  const [maxDiscount, setMaxDiscount] = useState(String(voucher?.maxDiscount ?? 0));
  const [minSpend, setMinSpend] = useState(String(voucher?.minSpend ?? 0));
  const [quota, setQuota] = useState(voucher?.quota ?? 0);
  const [isActive, setIsActive] = useState(voucher?.isActive ?? true);
  // An untouched open-ended validity from another client is kept as it is.
  const [validity, setValidity] = useState({
    validFrom: voucher?.validFrom ?? null,
    validTo: voucher?.validTo ?? null,
  });
  const days: BusinessRange | null = voucherDays(validity.validFrom, validity.validTo, timeZone);
  const terms = {
    type,
    value: parseVoucherValue(value, type) ?? Number.NaN,
    maxDiscount: parseMoney(maxDiscount) ?? Number.NaN,
    minSpend: parseMoney(minSpend) ?? Number.NaN,
    ...validity,
    quota,
    isActive,
  };
  const serverField = voucherServerField(failure);
  const form = useForm({
    errors: translateFieldErrors(voucherFieldErrors({ code: voucher ? null : code, terms }), message),
    order: voucherFieldOrder,
    values: { code, value, maxDiscount, minSpend, quota, validTo: validity.validTo },
    server: serverFieldError(failure, serverField, message),
    busy,
  });
  const labels = {
    code: t('Mã voucher'),
    value: type === 'PERCENT' ? t('Mức giảm (%)') : t('Mức giảm (VND)'),
    maxDiscount: t('Giảm tối đa (VND)'),
    minSpend: t('Đơn tối thiểu (VND)'),
    quota: t('Số lượt dùng tối đa'),
    validTo: t('Thời gian hiệu lực'),
  };
  const save = () => {
    const parsed = voucherTermsSchema.safeParse(terms);
    if (parsed.success) onSave(code, parsed.data);
  };
  const moment = (instant: string | null) => (instant ? formatDate(instant, intl, timeZone) : '…');
  const dirty = useDraftChanges({ code, type, value, maxDiscount, minSpend, quota, isActive, validity });
  return (
    <Form form={form} onSubmit={save}>
      <DesktopOverlay
        isDirty={dirty}
        closeDisabled={busy}
        showClose
        title={voucher ? t('Chỉnh sửa voucher {0}', voucher.code) : t('Thêm voucher')}
        onClose={onClose}
        footer={
          <>
            <DesktopOverlayClose intent="outline" disabled={busy} onPress={onClose}>
              {t('Hủy')}
            </DesktopOverlayClose>
            <Form.Submit component={Button} busyLabel={t('Đang lưu…')}>
              {t('Lưu voucher')}
            </Form.Submit>
          </>
        }
      >
        <>
          {voucher ? (
            <Text fontWeight="600">{t('Mã voucher: {0}', voucher.code)}</Text>
          ) : (
            <FormField
              appearance="comfortable"
              disabled={busy}
              label={labels.code}
              name="code"
              placeholder={t('Ví dụ: HE2026')}
              hint={t('Chữ in hoa, số, "-" hoặc "_", 2–40 ký tự. Để trống để hệ thống tự tạo mã.')}
              initialValue={code}
              onChange={setCode}
            />
          )}
          <ChoiceField
            label={t('Loại giảm giá')}
            required
            value={type}
            onValueChange={(next) => setType(next === 'FIXED' ? 'FIXED' : 'PERCENT')}
            options={[
              { value: 'PERCENT', label: t(voucherTypeLabels.PERCENT) },
              { value: 'FIXED', label: t(voucherTypeLabels.FIXED) },
            ]}
          />
          <FormField
            appearance="comfortable"
            disabled={busy}
            required
            label={labels.value}
            name="value"
            hint={type === 'PERCENT' ? t('Nhập phần trăm nguyên từ 1 đến 100.') : undefined}
            initialValue={value}
            onChange={setValue}
          />
          <FormGrid columns={2} gap={16}>
            <FormField
              appearance="comfortable"
              disabled={busy}
              label={labels.maxDiscount}
              name="maxDiscount"
              hint={t('0 là không giới hạn.')}
              initialValue={maxDiscount}
              onChange={setMaxDiscount}
            />
            <FormField
              appearance="comfortable"
              disabled={busy}
              label={labels.minSpend}
              name="minSpend"
              hint={t('0 là không yêu cầu.')}
              initialValue={minSpend}
              onChange={setMinSpend}
            />
          </FormGrid>
          {/* The stepper keeps a whole count of 0 or more itself; a refused quota is marked and explained under it. */}
          <FieldGroup name="quota" label={labels.quota}>
            <StepperField
              label={labels.quota}
              invalid={!!form.error('quota')}
              hint={t('0 là không giới hạn.')}
              min={0}
              value={quota}
              disabled={busy}
              onChange={setQuota}
            />
          </FieldGroup>
          <YStack gap={8}>
            <DateRangeField
              label={labels.validTo}
              name="validTo"
              value={days}
              onValueChange={(range) => setValidity(voucherValidity(range, timeZone))}
            />
            <XStack gap={8} alignItems="center" flexWrap="wrap">
              <Text muted fontSize={12}>
                {validity.validFrom || validity.validTo
                  ? t('Hiệu lực: {0} – {1} (giờ khách sạn)', moment(validity.validFrom), moment(validity.validTo))
                  : t('Không giới hạn thời gian')}
              </Text>
              {(validity.validFrom || validity.validTo) && (
                <Button intent="link" disabled={busy} onPress={() => setValidity(voucherValidity(null, timeZone))}>
                  {t('Bỏ giới hạn thời gian')}
                </Button>
              )}
            </XStack>
          </YStack>
          <ChoiceField
            label={t('Trạng thái')}
            value={isActive ? 'on' : 'off'}
            onValueChange={(next) => setIsActive(next === 'on')}
            options={[
              { value: 'on', label: t('Đang áp dụng') },
              { value: 'off', label: t('Tạm dừng') },
            ]}
          />
        </>
        {!!failure && !serverField && (
          <ToastNotice tone="error" eventKey={failure}>
            {message(requestError(failure))}
          </ToastNotice>
        )}
      </DesktopOverlay>
    </Form>
  );
}
