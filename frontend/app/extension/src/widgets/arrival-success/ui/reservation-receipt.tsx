import { QrImage } from '@di/ui';
import { Theme, Bell, StayQrPaper, WelcomeCard, Text, YStack } from '@di/ui';
import type { ReservationQr } from '@repo/entities/reservation';
import { intlLocale } from '@repo/shared/i18n';
import { formatZonedTimeDate } from '@repo/shared/lib';
import { translateIn } from '@/shared/lib';
import type { PrintContent } from '../model/print-content';

interface Props {
  credential: ReservationQr;
  hotelName: string;
  roomLabel?: string;
  roomTypeName?: string;
  stayCode?: string;
  printable?: boolean;
  content?: PrintContent;
  /** The hotel's IANA zone; the stay end is printed in hotel time. */
  timeZone: string;
}

// E02 receipt: preserve the source layout around real reservation data.
export function ReservationReceipt(props: Props) {
  return (
    <Theme name="light">
      <ReceiptContent {...props} />
    </Theme>
  );
}
function ReceiptContent({
  credential,
  hotelName,
  roomLabel,
  roomTypeName,
  stayCode,
  printable,
  content,
  timeZone,
}: Props) {
  const language = content?.language ?? 'vi';
  const phrase = (key: string, ...values: unknown[]) =>
    language === 'both'
      ? `${translateIn('vi', key, ...values)} / ${translateIn('en', key, ...values)}`
      : translateIn(language, key, ...values);
  const dateLocale = intlLocale(language === 'both' ? 'vi' : language);
  if (content?.template === 'welcome')
    return (
      <WelcomeCard
        hotelName={hotelName}
        greeting={phrase(content.greeting)}
        roomLabel={roomLabel ? phrase('PHÒNG {0}', roomLabel) : undefined}
        className={printable ? 'reservation-print' : undefined}
        qr={<QrImage value={credential.guestUrl} size={180} label={phrase('Mã QR truy cập dịch vụ lưu trú')} />}
        instructions={content.instructions ? phrase('Quét mã để bắt đầu kỳ nghỉ') : undefined}
        services={
          <YStack alignItems="center" gap={3}>
            <Bell size={22} color="$primary" />
            <Text fontSize={11} lineHeight={16} textAlign="center">
              {phrase('Yêu cầu dịch vụ')}
            </Text>
          </YStack>
        }
        expiry={
          content.expiry
            ? phrase('Kết thúc lưu trú: {0}', formatZonedTimeDate(credential.expiresAt, dateLocale, timeZone))
            : undefined
        }
        message={phrase(content.message)}
      />
    );
  return (
    <StayQrPaper
      className={printable ? 'reservation-print' : undefined}
      hotelName={hotelName}
      greeting={content?.greeting ? phrase(content.greeting) : undefined}
      room={roomLabel ? phrase('PHÒNG {0}', roomLabel) : undefined}
      roomType={roomTypeName}
      heading={phrase('Dịch vụ trong tầm tay')}
      qr={<QrImage value={credential.guestUrl} size={200} label={phrase('Mã QR truy cập dịch vụ lưu trú')} />}
      instructions={
        content?.instructions !== false
          ? {
              title: phrase('Quét mã bằng camera điện thoại'),
              detail: phrase('để sử dụng dịch vụ trong thời gian lưu trú.'),
            }
          : undefined
      }
      expiry={
        content?.expiry !== false
          ? {
              label: phrase('Hiệu lực đến'),
              value: formatZonedTimeDate(credential.expiresAt, dateLocale, timeZone),
            }
          : undefined
      }
      stayCode={stayCode ? [phrase('Mã lưu trú'), stayCode].join(' · ') : undefined}
      note={
        roomLabel ? phrase('Mã dành riêng cho khách phòng {0}.', roomLabel) : phrase('Mã chỉ dùng cho kỳ lưu trú này')
      }
      message={content?.message ? phrase(content.message) : undefined}
    />
  );
}
