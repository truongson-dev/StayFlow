import { useId } from 'react';
import { Checkbox, FieldGroup, Form, ShieldCheck, Text, XStack, YStack, useForm } from '@di/ui';
import { guestTermsFieldErrors, guestTermsFieldOrder } from '@repo/features/accept-guest-terms';
import { translateFieldErrors } from '@repo/shared/lib';
import { useGuestText } from '@/shared/lib';

export const guestTermsUrl = 'https://room.diid.vn/landing-page/dieu-khoan-su-dung';

export type GuestTermsFieldsProps = { checked: boolean; onCheckedChange: (checked: boolean) => void };

/** The document link is independent of the checkbox; reading never accepts terms. */
export function GuestTermsFields({ checked, onCheckedChange }: GuestTermsFieldsProps) {
  const { t } = useGuestText();
  const id = useId();
  return (
    <XStack alignItems="center" gap="$sm">
      <Checkbox
        id={id}
        aria-required
        aria-label={t('Tôi đồng ý với Điều khoản sử dụng')}
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <Text flex={1}>
        <label htmlFor={id} style={{ cursor: 'pointer' }}>
          {t('Tôi đồng ý với')}{' '}
        </label>
        <Text asChild color="$actionTextThemed" textDecorationLine="underline">
          <a href={guestTermsUrl} target="_blank" rel="noopener noreferrer">
            {t('Điều khoản sử dụng')}
          </a>
        </Text>
      </Text>
    </XStack>
  );
}

export function GuestTermsGate({
  checked,
  onCheckedChange,
  onContinue,
}: GuestTermsFieldsProps & { onContinue: () => void }) {
  const { t, message } = useGuestText();
  const form = useForm({
    errors: translateFieldErrors(guestTermsFieldErrors(checked), message),
    order: guestTermsFieldOrder,
  });
  return (
    <Form form={form} onSubmit={onContinue}>
      <YStack flex={1} minHeight={0}>
        <YStack flex={1} minHeight={0} padding="$lg" gap="$lg" justifyContent="flex-start" paddingTop="$xl">
          <YStack gap="$sm">
            <YStack
              width={56}
              height={56}
              borderRadius="$radius.field"
              backgroundColor="$subtle"
              alignItems="center"
              justifyContent="center"
              marginBottom="$xs"
              aria-hidden
            >
              <ShieldCheck size={28} color="$actionTextThemed" />
            </YStack>
            <Text variant="hero" role="heading" aria-level={1}>
              {t('Trước khi sử dụng dịch vụ')}
            </Text>
            <Text muted>{t('Vui lòng đọc và đồng ý với Điều khoản sử dụng để tiếp tục.')}</Text>
          </YStack>
          <FieldGroup name="terms" label={t('Điều khoản sử dụng')}>
            <YStack padding="$sm" borderRadius="$radius.field" backgroundColor="$subtle">
              <GuestTermsFields checked={checked} onCheckedChange={onCheckedChange} />
            </YStack>
          </FieldGroup>
        </YStack>
        <YStack padding="$lg" flexShrink={0}>
          <Form.Submit>{t('Đồng ý và tiếp tục')}</Form.Submit>
        </YStack>
      </YStack>
    </Form>
  );
}
