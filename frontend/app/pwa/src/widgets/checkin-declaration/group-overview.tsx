import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Bed, Button, Calendar, Card, Clipboard, Clock, Eye, QrImage, Text, XStack, YStack } from '@di/ui';
import { CheckinStepIllustration } from '@di/ui/checkin-journey.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { PagedText } from '@di/ui/paged-text.web';
import { intlLocale } from '@repo/shared/i18n';
import { formatBusinessDate } from '@repo/shared/lib';
import { checkinGroupQrPayload, type CheckinGroup } from '@repo/entities/checkin-group';
import { formatTime, useGuestText } from '@/shared/lib';
import { useElementSize, useGuestViewport } from '@/shared/platform';
import { groupStatusLabels, purposeLabels, roomPreferenceLabels } from './labels';

/** A bounded handoff: the scannable code stays visible; long trip details have their own pages. */
export function GroupOverview({
  group,
  accommodationId,
  actions,
}: {
  group: CheckinGroup;
  accommodationId: string;
  actions?: ReactNode;
}) {
  const { t, locale } = useGuestText();
  const viewport = useGuestViewport();
  const codeArea = useElementSize();
  const [details, setDetails] = useState(false);
  const [roomReading, setRoomReading] = useState(false);
  const [longRoom, setLongRoom] = useState(false);
  const roomRef = useRef<unknown>(null);
  const landscape = viewport.width >= 520 && viewport.height < 480;
  const showFallback = !landscape && viewport.height >= 640;
  const artHeight = Math.max(64, Math.min(88, (codeArea.height || 256) - 192));
  const qrSize = Math.max(
    landscape ? 64 : 160,
    Math.min(
      220,
      (codeArea.height || (landscape ? 130 : 256)) - (landscape ? 26 : artHeight + 32 + (showFallback ? 24 : 0)),
    ),
  );
  const submitted = group.status === 'SUBMITTED';
  const shortDate = (date: string) => formatBusinessDate(date, intlLocale(locale));
  const roomName =
    group.preferredRoomTypeName ??
    (group.roomPreference ? t(roomPreferenceLabels[group.roomPreference]) : t('Chưa chọn hạng phòng'));
  useLayoutEffect(() => {
    const node = roomRef.current;
    if (!(node instanceof HTMLElement)) return;
    const measure = () =>
      setLongRoom(node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [details, roomReading, roomName, viewport.width, locale]);
  const heading = (
    <YStack gap="$xs" paddingTop="$sm" flexShrink={0}>
      <XStack alignItems="center" gap="$sm" minHeight={48}>
        <YStack flex={1} minWidth={0}>
          <Text role="heading" aria-level={1} variant="hero">
            {submitted ? t('Đưa mã cho lễ tân') : t(groupStatusLabels[group.status])}
          </Text>
        </YStack>
      </XStack>
      {!submitted && (
        <Text variant="caption" color="$actionTextThemed">
          {t('Bản khai báo đã đóng: đã nhận phòng hoặc đã hết hạn.')}
        </Text>
      )}
    </YStack>
  );
  const code = (
    <YStack ref={codeArea.ref} flex={1} minHeight={0} alignItems="center" justifyContent="center" gap="$xs">
      {submitted && !landscape && (
        <YStack width="100%" height={artHeight} minHeight={0}>
          <CheckinStepIllustration scene="reception" layout="fit" />
        </YStack>
      )}
      {submitted && (
        <XStack gap="$sm" alignItems="center">
          {landscape && (
            <YStack width={64} height={64}>
              <CheckinStepIllustration scene="reception" layout="fit" />
            </YStack>
          )}
          <Card flexShrink={0}>
            <QrImage
              value={checkinGroupQrPayload(accommodationId, group.code)}
              size={qrSize}
              label={t('Mã QR khai báo {0}', group.code)}
            />
          </Card>
        </XStack>
      )}
      <Text variant="subtitle" fontWeight="700" style={{ userSelect: 'text' }}>
        {group.code}
      </Text>
      {submitted && showFallback && (
        <Text variant="caption" muted>
          {t('Đọc mã nếu không quét được.')}
        </Text>
      )}
    </YStack>
  );
  const detailButton = (
    <Button
      intent="outline"
      onPress={() => {
        setRoomReading(false);
        setDetails(true);
      }}
    >
      {t('Thông tin lưu trú')}
    </Button>
  );
  const actionGroup = (
    <YStack gap="$xs" flexShrink={0} data-testid="declaration-result-actions">
      {detailButton}
      {actions}
    </YStack>
  );
  return (
    <YStack flex={1} minHeight={0} width="100%" gap="$xs">
      {heading}
      {landscape ? (
        <XStack flex={1} minHeight={0} gap="$lg" alignItems="center">
          <YStack flex={1} height="100%" minHeight={0} minWidth={0}>
            {code}
          </YStack>
          <YStack flex={1} minWidth={0} gap="$sm">
            {actionGroup}
          </YStack>
        </XStack>
      ) : (
        <>
          {code}
          {actionGroup}
        </>
      )}
      {details && (
        <ContentDialog
          title={t(roomReading ? 'Hạng phòng mong muốn' : 'Thông tin lưu trú')}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setDetails(false)}
        >
          {roomReading ? (
            <>
              <YStack height={Math.max(96, Math.min(280, (viewport.height || 568) - 200))} minHeight={0}>
                <PagedText
                  text={roomName}
                  label={t('Hạng phòng mong muốn')}
                  previousLabel={t('Trang trước')}
                  nextLabel={t('Trang tiếp')}
                />
              </YStack>
              <Button intent="outline" icon={ArrowLeft} onPress={() => setRoomReading(false)}>
                {t('Quay lại')}
              </Button>
            </>
          ) : (
            <YStack gap="$md">
              <XStack gap="$sm">
                {[
                  { label: t('Nhận phòng'), date: group.checkInDate },
                  { label: t('Trả phòng'), date: group.checkOutDate },
                ].map((item) => (
                  <Card key={item.label} flex={1} minWidth={0} backgroundColor="$subtle">
                    <YStack padding="$sm" gap="$xs">
                      <XStack alignItems="center" gap="$xs">
                        <Calendar size={16} strokeWidth={2.2} color="$actionTextThemed" />
                        <Text variant="caption" muted>
                          {item.label}
                        </Text>
                      </XStack>
                      <Text fontWeight="700" style={{ overflowWrap: 'anywhere' }}>
                        {shortDate(item.date)}
                      </Text>
                    </YStack>
                  </Card>
                ))}
              </XStack>
              <XStack gap="$sm" alignItems="flex-start">
                <YStack padding="$xs" borderRadius="$radius.circle" backgroundColor="$subtle">
                  <Clipboard size={20} strokeWidth={2.2} color="$actionTextThemed" />
                </YStack>
                <YStack flex={1} minWidth={0} gap="$xs">
                  <Text variant="caption" muted>
                    {t('Mục đích lưu trú')}
                  </Text>
                  <Text fontWeight="600">{t(purposeLabels[group.purpose])}</Text>
                </YStack>
              </XStack>
              <XStack gap="$sm" alignItems="flex-start">
                <YStack padding="$xs" borderRadius="$radius.circle" backgroundColor="$subtle">
                  <Bed size={20} strokeWidth={2.2} color="$actionTextThemed" />
                </YStack>
                <YStack flex={1} minWidth={0} gap="$xs">
                  <Text variant="caption" muted>
                    {t('Hạng phòng mong muốn')}
                  </Text>
                  <Text
                    ref={(node) => {
                      roomRef.current = node;
                    }}
                    fontWeight="600"
                    numberOfLines={2}
                  >
                    {roomName}
                  </Text>
                  {longRoom && (
                    <Button intent="ghost" icon={Eye} onPress={() => setRoomReading(true)}>
                      {t('Xem đầy đủ')}
                    </Button>
                  )}
                </YStack>
              </XStack>
              <XStack gap="$xs" alignItems="flex-start">
                <Clock size={14} strokeWidth={2.2} color="$muted" />
                <Text flex={1} variant="caption" muted>
                  {t('Bản khai báo hết hạn lúc {0}.', formatTime(group.expiresAt, locale))}
                </Text>
              </XStack>
            </YStack>
          )}
        </ContentDialog>
      )}
    </YStack>
  );
}
