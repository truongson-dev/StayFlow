import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, LoadFailedState, QrImage, Text, ToastNotice, YStack } from '@di/ui';
import { checkinLinkQueryOptions } from '@repo/entities/guest';
import type { HttpClient } from '@repo/shared/api';
import { printElement } from '@/shared/platform';
import { translateUi, useUiLanguage } from '@/shared/lib';

export function HotelCheckinQr({
  dependencies: d,
  hotelName,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  hotelName: string;
}) {
  useUiLanguage();
  const link = useQuery(checkinLinkQueryOptions(d.client, d.sessionScope, d.accommodationId));
  const paper = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const [failed, setFailed] = useState(false);
  const print = async () => {
    if (!paper.current || printing) return;
    setPrinting(true);
    setFailed(false);
    try {
      await printElement(paper.current, hotelName, { width: 148, height: 210 });
    } catch {
      setFailed(true);
    } finally {
      setPrinting(false);
    }
  };
  return (
    <YStack gap="$md">
      {link.isPending && <Text role="status">{translateUi('Đang tải…')}</Text>}
      {link.isError && !link.data && (
        <LoadFailedState message={translateUi('Chưa tải được mã QR khai báo.')} onRetry={() => void link.refetch()} />
      )}
      {link.data && (
        <>
          <div
            ref={paper}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
              padding: 24,
              background: 'white',
              color: 'black',
            }}
          >
            <Text fontSize={22} fontWeight="700" textAlign="center" color="black">
              {hotelName}
            </Text>
            <Text fontSize={18} textAlign="center" color="black">
              {translateUi('Khai báo trước khi nhận phòng')}
            </Text>
            <QrImage value={link.data.url} size={256} label={translateUi('Mã QR khai báo trước')} />
            <Text textAlign="center" color="black">
              {translateUi('Quét mã để khai báo thông tin. Đưa mã hoàn tất cho lễ tân khi nhận phòng.')}
            </Text>
          </div>
          <ContentDialogActions>
            <Button disabled={printing} onPress={() => void print()}>
              {translateUi('In mã QR')}
            </Button>
          </ContentDialogActions>
        </>
      )}
      {failed && <ToastNotice tone="error">{translateUi('Không mở được cửa sổ in. Vui lòng thử lại.')}</ToastNotice>}
    </YStack>
  );
}
