import type { ReactNode } from 'react';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { Button, Download, FileArchive, Folder, Info, Puzzle, RefreshCw, Text, XStack, YStack } from '@di/ui';
import { translateUi } from '@/shared/lib';

/**
 * How a receptionist installs a newer unpacked extension: download the zip the backend names for this environment,
 * extract it over the folder Chrome already loads, then reload the extension. Chrome does not tell an extension which
 * folder it was loaded from, so step 2 names the folder generically.
 */
export function ExtensionUpdateGuide({
  version,
  url,
  busy,
  error,
  onReload,
  onClose,
}: {
  version?: string;
  /** The zip download; without one, step 1 says where to ask. */
  url?: string;
  busy: boolean;
  error: 'busy' | 'failed' | null;
  onReload: () => void;
  onClose: () => void;
}) {
  return (
    <ContentDialog
      title={translateUi('Cập nhật extension trong 3 bước')}
      closeLabel={translateUi('Đóng')}
      closePlacement="header"
      maxWidth={640}
      onClose={onClose}
    >
      <YStack gap={16}>
        {version && <Text color="$operationsTextMutedThemed">{translateUi('Phiên bản mới {0}', version)}</Text>}
        <Step
          number={1}
          title={translateUi('Tải bản mới')}
          detail={translateUi('Tải file cài đặt phiên bản extension mới nhất về máy.')}
          figure={<FileArchive size={56} color="$actionTextThemed" strokeWidth={1.5} />}
        >
          {url ? (
            <Button asChild alignSelf="flex-start">
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit', font: 'inherit', textDecoration: 'none' }}
              >
                <Download size={18} color="$primaryForeground" />
                {translateUi('Tải file .zip')}
              </a>
            </Button>
          ) : (
            <Text color="$operationsWarningTextThemed">
              {translateUi('Chưa có đường tải. Hãy liên hệ quản trị viên để nhận file cài đặt.')}
            </Text>
          )}
        </Step>
        <Step
          number={2}
          title={translateUi('Giải nén đè vào đúng thư mục extension cũ')}
          detail={translateUi('Giải nén file vừa tải và chép đè vào đúng thư mục extension cũ trên máy.')}
          figure={<Folder size={56} color="$actionTextThemed" strokeWidth={1.5} />}
        >
          <XStack
            alignSelf="flex-start"
            alignItems="center"
            gap={8}
            paddingHorizontal={12}
            paddingVertical={6}
            borderRadius="$radius.field"
            backgroundColor="$operationsInfoSurfaceThemed"
          >
            <Folder size={18} color="$actionTextThemed" />
            <Text>{translateUi('Thư mục bạn đã chọn khi cài extension StayFlow')}</Text>
          </XStack>
        </Step>
        <Step
          number={3}
          title={translateUi('Bấm Tải lại để dùng bản mới')}
          detail={translateUi('Sau khi giải nén xong, bấm Tải lại extension để áp dụng phiên bản mới.')}
          figure={
            <XStack alignItems="flex-end">
              <Puzzle size={56} color="$actionTextThemed" strokeWidth={1.5} />
              <RefreshCw size={24} color="$actionTextThemed" />
            </XStack>
          }
          last
        >
          <Button alignSelf="flex-start" disabled={busy} onPress={onReload}>
            <RefreshCw size={18} color="$primaryForeground" />
            {translateUi('Tải lại extension')}
          </Button>
          {error && (
            <Text color="$operationsDangerTextThemed" role="alert">
              {error === 'busy'
                ? translateUi('Hãy kết thúc thao tác đang chạy rồi thử lại.')
                : translateUi('Chưa thể cập nhật. Vui lòng thử lại.')}
            </Text>
          )}
        </Step>
        <XStack
          gap={10}
          alignItems="center"
          padding={12}
          borderRadius="$radius.field"
          backgroundColor="$operationsInfoSurfaceThemed"
        >
          <Info size={18} color="$actionTextThemed" />
          <Text flex={1}>{translateUi('Bạn không cần đăng nhập lại nếu giải nén đúng thư mục cũ.')}</Text>
        </XStack>
      </YStack>
    </ContentDialog>
  );
}

function Step({
  number,
  title,
  detail,
  figure,
  last = false,
  children,
}: {
  number: number;
  title: string;
  detail: string;
  figure: ReactNode;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <XStack
      gap={16}
      alignItems="flex-start"
      paddingBottom={last ? 0 : 16}
      borderBottomWidth={last ? 0 : 1}
      borderColor="$operationsBorderThemed"
    >
      <YStack
        width={44}
        height={44}
        flexShrink={0}
        borderRadius={22}
        alignItems="center"
        justifyContent="center"
        backgroundColor="$operationsInfoSurfaceThemed"
      >
        <Text fontSize={20} lineHeight={24} fontWeight="700" color="$actionTextThemed">
          {number}
        </Text>
      </YStack>
      <YStack flex={1} minWidth={0} gap={8}>
        <Text role="heading" aria-level={3} fontSize={17} lineHeight={23} fontWeight="700">
          {title}
        </Text>
        <Text color="$operationsTextMutedThemed">{detail}</Text>
        {children}
      </YStack>
      <YStack width={72} flexShrink={0} alignItems="center" justifyContent="center" $compact={{ display: 'none' }}>
        {figure}
      </YStack>
    </XStack>
  );
}
