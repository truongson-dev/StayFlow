import { useEffect, useState } from 'react';
import { Button, Card, Stack, Text, QrImage } from '../../../shared/mobile-ui';
import type { ReservationQr } from '@repo/entities/reservation';
import { formatZonedTimeDate } from '@repo/shared/lib';
import { mobileDarkCardFrame, useMobileText } from '../../../shared/lib';

export function ReservationQrView({
  credential,
  onHide,
  timeZone,
}: {
  credential: ReservationQr;
  onHide: () => void;
  timeZone: string;
}) {
  const { t, dateLocale } = useMobileText();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const expired = Date.parse(credential.expiresAt) <= now;
  return (
    <Card
      backgroundColor="$surfaceWhiteThemed"
      borderRadius={16}
      borderWidth={1}
      borderColor="$operationsBorderThemed"
      padding={20}
      gap={14}
      shadowColor="$shadowColor"
      shadowOpacity={0.7}
      shadowOffset={{ width: 0, height: 3 }}
      shadowRadius={8}
      elevation={3}
      overflow="visible"
      $theme-dark={mobileDarkCardFrame}
    >
      <Text fontSize={16} lineHeight={22} fontWeight="700" color="$mobileTextPrimary">
        {t('Mã QR dành cho khách')}
      </Text>
      {expired ? (
        <Text color="$mobileTextSecondary">{t('Mã QR đã hết hạn. Tạo mã mới nếu cần tiếp tục.')}</Text>
      ) : (
        <>
          <Stack
            width="100%"
            maxWidth={260}
            alignSelf="center"
            alignItems="center"
            justifyContent="center"
            backgroundColor="$surfaceWhiteLiteral"
            borderRadius={12}
            padding={16}
            shadowColor="$shadowColor"
            shadowOpacity={0.2}
            shadowRadius={6}
            elevation={2}
          >
            <QrImage value={credential.guestUrl} size={220} label={t('Mã QR truy cập dịch vụ cho khách')} />
          </Stack>
          <Text color="$mobileTextSecondary" fontSize={13} textAlign="center">
            {t('Hiệu lực đến {0}', formatZonedTimeDate(credential.expiresAt, dateLocale, timeZone))}
          </Text>
          <Text fontSize={14} lineHeight={20} textAlign="center" color="$mobileTextPrimary">
            {t('Đưa mã này cho khách của phòng tương ứng để truy cập dịch vụ lưu trú.')}
          </Text>
        </>
      )}
      <Button intent="outline" onPress={onHide}>
        {t('Ẩn mã QR')}
      </Button>
    </Card>
  );
}
