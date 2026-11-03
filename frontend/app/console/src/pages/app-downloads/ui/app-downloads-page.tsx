import { useState } from 'react';
import { Apple, Button, Chrome, ExternalLink, QrCode, QrImage, Smartphone, Text, XStack, YStack } from '@di/ui';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import { LinkButton } from '@di/ui/marketing.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { officialStoreUrls } from '@repo/shared/config';
import { useConsoleText } from '@/shared/i18n';

type Store = {
  platform: keyof typeof officialStoreUrls;
  /** Product names are not translated. */
  name: string;
  /** Vietnamese source key, translated at render. */
  audience: string;
  storeName: string;
  Icon: typeof Chrome;
  /** A phone store can be opened from its QR code; the browser extension cannot. */
  qr?: true;
};

const stores: readonly Store[] = [
  {
    platform: 'EXTENSION',
    name: 'Chrome Extension',
    audience: 'Cho lễ tân · check-in, trả phòng, nhiệm vụ',
    storeName: 'Chrome Web Store',
    Icon: Chrome,
  },
  {
    platform: 'ANDROID',
    name: 'Android',
    audience: 'Cho buồng phòng, kỹ thuật, quản lý',
    storeName: 'Google Play',
    Icon: Smartphone,
    qr: true,
  },
  {
    platform: 'IOS',
    name: 'iOS',
    audience: 'Cho nhân viên dùng iPhone',
    storeName: 'App Store',
    Icon: Apple,
    qr: true,
  },
];

/** Where Owner, Agency and Admin install the StayFlow apps; every link is the official store link the apps share. */
export function AppDownloadsPage() {
  const { t } = useConsoleText();
  const [qrStore, setQrStore] = useState<Store | null>(null);
  return (
    <YStack gap={16} maxWidth={760}>
      <Text muted>{t('Cài ứng dụng StayFlow cho từng vai trò trong khách sạn.')}</Text>
      <section className={surface.tableFlat} aria-label={t('Danh sách ứng dụng')}>
        {stores.map((store, index) => (
          <XStack
            key={store.platform}
            alignItems="center"
            gap={16}
            padding={16}
            flexWrap="wrap"
            borderTopWidth={index === 0 ? 0 : 1}
            borderColor="$borderColor"
          >
            <store.Icon size={28} color="$muted" />
            <YStack flex={1} minWidth={200} gap={2}>
              <Text fontSize={15} fontWeight="600">
                {store.name}
              </Text>
              <Text muted fontSize={13}>
                {t(store.audience)}
              </Text>
            </YStack>
            <XStack alignItems="center" gap={8}>
              <LinkButton
                intent="outline"
                href={officialStoreUrls[store.platform]}
                target="_blank"
                rel="noopener noreferrer"
              >
                {store.storeName}
                <ExternalLink size={16} />
              </LinkButton>
              {store.qr && (
                <Button
                  intent="outline"
                  iconOnly
                  aria-label={t('Mã QR {0}', store.storeName)}
                  onPress={() => setQrStore(store)}
                >
                  <QrCode size={20} />
                </Button>
              )}
            </XStack>
          </XStack>
        ))}
      </section>
      <Text muted fontSize={12}>
        {t('Bấm biểu tượng QR để quét bằng điện thoại.')}
      </Text>
      {qrStore && (
        <ContentDialog
          title={t('Mã QR {0}', qrStore.storeName)}
          closeLabel={t('Đóng')}
          closePlacement="header"
          maxWidth={360}
          onClose={() => setQrStore(null)}
        >
          <YStack alignItems="center">
            <QrImage value={officialStoreUrls[qrStore.platform]} size={240} label={t('Mã QR {0}', qrStore.storeName)} />
          </YStack>
        </ContentDialog>
      )}
    </YStack>
  );
}
