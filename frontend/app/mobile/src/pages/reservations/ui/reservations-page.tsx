import { useRef, useState, type ComponentRef } from 'react';
import { Button, Card, FieldGroup, FormScope, FormSection, Input, Stack, useForm } from '../../../shared/mobile-ui';
import { reservationLookupFieldErrors } from '@repo/features/register-reservation';
import { translateFieldErrors } from '@repo/shared/lib';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

/** The stay code to look up; an empty code shows its problem under the field and focuses it on press. */
function LookupCode({ code, onChange }: { code: string; onChange: (value: string) => void }) {
  const { t } = useMobileText();
  const ref = useRef<ComponentRef<typeof Input>>(null);
  return (
    <FieldGroup name="code" label={t('Mã lưu trú')} control={ref}>
      <Input
        ref={ref}
        accessibilityLabel={t('Mã lưu trú')}
        placeholder={t('Mã lưu trú')}
        value={code}
        onChangeText={onChange}
        autoCapitalize="characters"
        autoCorrect={false}
      />
    </FieldGroup>
  );
}

export function ReservationsPage({
  onRegister,
  onLookup,
}: {
  onRegister?: () => void;
  onLookup?: (code: string) => void;
}) {
  const { t, message } = useMobileText();
  const [code, setCode] = useState('');
  const lookup = useForm({
    errors: translateFieldErrors(reservationLookupFieldErrors(code), message),
    order: ['code'],
  });
  return (
    <Stack flexGrow={1} padding={16} paddingHorizontal="$lg" gap={16} backgroundColor="$surfaceWhiteThemed">
      {onRegister && (
        <Button intent="primary" onPress={onRegister}>
          {t('Tạo lưu trú và mã QR')}
        </Button>
      )}
      {onLookup && (
        <Card
          backgroundColor="$surfaceWhiteThemed"
          borderRadius={16}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          padding={20}
          gap={16}
          shadowColor="$shadowColor"
          shadowOpacity={0.7}
          shadowOffset={{ width: 0, height: 3 }}
          shadowRadius={8}
          elevation={3}
          overflow="visible"
          $theme-dark={mobileDarkCardFrame}
        >
          <FormSection title={t('Tra cứu lưu trú')} description={t('Nhập mã lưu trú được cung cấp khi tạo.')}>
            <FormScope form={lookup}>
              <LookupCode code={code} onChange={setCode} />
              <Button onPress={() => lookup.submit(() => onLookup(code))}>{t('Xem lưu trú')}</Button>
            </FormScope>
          </FormSection>
        </Card>
      )}
    </Stack>
  );
}
