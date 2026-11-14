import { useState } from 'react';
import { Button, CheckCircle, Info, Text, XStack, YStack } from '@di/ui';
import { arrivalContactMatch, type ArrivalContact } from '@repo/entities/booking';
import { translateUi, useUiLanguage } from '@/shared/lib';

function Contact({ person }: { person: ArrivalContact }) {
  return (
    <YStack gap="$xs">
      <Text fontWeight="600">{person.fullName || translateUi('Chưa có họ tên')}</Text>
      <Text color="$muted">{person.phone || translateUi('Chưa có số điện thoại')}</Text>
    </YStack>
  );
}

/** Advisory comparison: discrepancies never prevent reception from checking a guest in. */
export function BookingArrivalContact({
  booker,
  expected,
  declared,
}: {
  booker: ArrivalContact;
  expected?: ArrivalContact | null;
  declared: ArrivalContact[];
}) {
  useUiLanguage();
  const match = arrivalContactMatch(expected ?? {}, declared);
  const [expanded, setExpanded] = useState(false);
  const matched = match === 'match';
  const sameBooker = !!expected && booker.fullName === expected.fullName && booker.phone === expected.phone;
  const StatusIcon = matched ? CheckCircle : Info;
  const status = matched
    ? 'Thông tin trùng khớp'
    : match === 'mismatch'
      ? 'Thông tin khách chưa khớp'
      : 'Chưa đủ thông tin đối chiếu';
  return (
    <YStack gap="$md" padding="$md" backgroundColor="$background" borderRadius="$md">
      <XStack alignItems="center" gap="$sm">
        <Text flex={1} fontWeight="700">
          {translateUi('Đối chiếu đặt phòng')}
        </Text>
        {matched && (
          <Button intent="ghost" aria-expanded={expanded} onPress={() => setExpanded(!expanded)}>
            {translateUi(expanded ? 'Thu gọn' : 'Xem chi tiết')}
          </Button>
        )}
      </XStack>
      {(!matched || expanded) && (
        <XStack gap="$md" alignItems="flex-start" flexWrap="wrap">
          <YStack flex={1} minWidth={130} gap="$sm">
            <Text color="$muted">{translateUi('Khách trên booking')}</Text>
            <Contact person={expected ?? {}} />
          </YStack>
          <YStack flex={1} minWidth={130} gap="$sm">
            <Text color="$muted">{translateUi('Khách đến nhận phòng')}</Text>
            {declared.length ? (
              declared.map((person, index) => <Contact key={index} person={person} />)
            ) : (
              <Contact person={{}} />
            )}
          </YStack>
        </XStack>
      )}
      {(!sameBooker || !matched || expanded) && (
        <Text color="$muted">
          {translateUi('Người đặt: {0}', [booker.fullName, booker.phone].filter(Boolean).join(' · '))}
        </Text>
      )}
      <XStack gap="$sm" alignItems="flex-start" role={matched ? 'status' : 'alert'}>
        <StatusIcon size={20} color={matched ? '$primary' : '$operationsWarningTextThemed'} />
        <YStack flex={1} gap="$xs">
          <Text fontWeight="600" color={matched ? '$primary' : '$operationsWarningTextThemed'}>
            {translateUi(status)}
          </Text>
          {!matched && (
            <Text>{translateUi('Xác minh tên và số điện thoại với khách. Bạn vẫn có thể tiếp tục nhận phòng.')}</Text>
          )}
        </YStack>
      </XStack>
    </YStack>
  );
}
