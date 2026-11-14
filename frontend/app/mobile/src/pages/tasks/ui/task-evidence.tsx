import type { ReactNode } from 'react';
import { ContentDialog, useDialogChoice } from '@di/ui/option-dialog.native';
import {
  ToastNotice,
  Button,
  Camera,
  CheckCircle,
  FieldGroup,
  Images,
  InteractionRow,
  RefreshCw,
  Spinner,
  Stack,
  Text,
  Trash2,
  Video,
  XStack,
  LoadFailedState,
  useUiText,
} from '@di/ui';
import type { FileInput, MediaPickerSource } from '@repo/shared/platform';
import { AttachmentImage } from '../../../widgets/attachment-image';
import { VideoAttachment as AttachmentVideo } from '@di/ui/video-attachment.native';
import { useMobileText } from '../../../shared/lib';

type Evidence = {
  id: string;
  name: string;
  mediaType: string;
  source: { uri: string; headers?: Record<string, string> };
};
/** `error` is the raw upload failure; it is described in the active language at render time. */
export type EvidenceDraft = { key: string; file: FileInput; error?: unknown };
export function TaskEvidence({
  items,
  drafts,
  uploadingKey,
  loading,
  loadError,
  onReload,
  editable,
  busy,
  error,
  onRemove,
  onPick,
  completion,
  maxFiles,
}: {
  maxFiles: number;
  items: Evidence[];
  drafts: EvidenceDraft[];
  uploadingKey: string | null;
  loading: boolean;
  loadError: unknown;
  onReload(): void;
  editable: boolean;
  busy: boolean;
  error: unknown;
  onRemove(key: string): void;
  onPick(source: MediaPickerSource, replaceKey?: string): void;
  completion: ReactNode;
}) {
  const { t, errorText } = useMobileText();
  // A replacement opens its native sheet only after the choice dialog has closed (iOS drops it otherwise).
  const replaceDialog = useDialogChoice<MediaPickerSource, string>((source, key) => onPick(source, key));
  const count = items.length + drafts.length;
  const previews = [
    ...items.map((item) => ({
      key: item.id,
      name: item.name,
      mediaType: item.mediaType,
      source: item.source,
      saved: true,
      error: undefined as unknown,
    })),
    ...drafts.map((item) => ({
      key: item.key,
      name: item.file.name,
      mediaType: item.file.mediaType,
      source: { uri: item.file.kind === 'uri' ? item.file.uri : '' },
      saved: false,
      error: item.error,
    })),
  ];
  return (
    // The 1dp inset keeps the right border of the last tile inside the dialog's clip when thirds round up (R6-10).
    <Stack gap={18} paddingHorizontal={1}>
      <Stack gap={16}>
        <XStack alignItems="flex-start" gap={10}>
          <Stack flex={1} gap={4}>
            <Text fontSize={14} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
              {t('Kết quả công việc')}
            </Text>
            <Text color="$mobileTextSecondary" fontSize={13} lineHeight={20}>
              {t('Ảnh hoặc video không bắt buộc, bạn có thể thêm nếu muốn.')}
            </Text>
          </Stack>
          <Text paddingVertical={4} fontSize={12} lineHeight={16} fontWeight="bold" color="$actionTextThemed">
            {count}/{maxFiles}
          </Text>
        </XStack>
        {loading && <Spinner accessibilityLabel={t('Đang tải bằng chứng')} />}
        {Boolean(loadError) && (
          <>
            <ToastNotice tone="error" eventKey={loadError} action={{ label: t('Thử lại'), onPress: onReload }}>
              {t('Chưa tải được bằng chứng.')}
            </ToastNotice>
            <LoadFailedState message={t('Chưa tải được bằng chứng.')} onRetry={onReload} />
          </>
        )}
        {count > 0 && (
          <XStack gap={8} alignItems="flex-start">
            {previews.map((item, index) => (
              <Stack key={item.key} flex={1} minWidth={0} gap={6}>
                <Stack borderRadius="$surface" overflow="hidden" backgroundColor="$subtle">
                  {item.mediaType.startsWith('image/') ? (
                    <AttachmentImage autoLoad thumbnail name={item.name} source={item.source} />
                  ) : (
                    <AttachmentVideo autoLoad thumbnail compact name={item.name} source={item.source} />
                  )}
                </Stack>
                <XStack alignItems="center" gap={4}>
                  <Text flex={1} fontSize={12} color="$muted">
                    {index + 1}. {item.mediaType.startsWith('video/') ? t('Video') : t('Ảnh')}
                  </Text>
                  {item.saved && <CheckCircle size={16} color="$mobileSuccessText" />}
                </XStack>
                {uploadingKey === item.key ? (
                  <XStack gap={4} alignItems="center">
                    <Spinner size="small" />
                    <Text fontSize={12}>{t('Đang gửi…')}</Text>
                  </XStack>
                ) : item.saved ? (
                  <Text fontSize={12} color="$mobileSuccessText">
                    {t('Đã tải lên')}
                  </Text>
                ) : (
                  <XStack gap={6}>
                    <Button
                      flex={1}
                      intent="outline"
                      iconOnly
                      disabled={busy}
                      accessibilityLabel={t('Thay tệp {0}', index + 1)}
                      onPress={() => replaceDialog.open(item.key)}
                    >
                      <RefreshCw size={17} color="$actionTextThemed" />
                    </Button>
                    <Button
                      flex={1}
                      intent="outline"
                      iconOnly
                      disabled={busy}
                      accessibilityLabel={t('Bỏ tệp {0}', index + 1)}
                      onPress={() => onRemove(item.key)}
                    >
                      <Trash2 size={17} color="$actionTextThemed" />
                    </Button>
                  </XStack>
                )}
                {item.error !== undefined && (
                  <ToastNotice tone="error" eventKey={item.error}>
                    {errorText(item.error)}
                  </ToastNotice>
                )}
              </Stack>
            ))}
            {Array.from({ length: Math.max(0, maxFiles - count) }, (_, index) => (
              <Stack
                key={`empty-${index}`}
                flex={1}
                minWidth={0}
                aspectRatio={1}
                borderRadius="$surface"
                borderWidth={1}
                borderStyle="dashed"
                borderColor="$borderColor"
                justifyContent="center"
                alignItems="center"
              >
                <Text color="$muted" fontSize={12}>
                  {count + index + 1}
                </Text>
              </Stack>
            ))}
          </XStack>
        )}
        {editable && count < maxFiles && (
          <EvidenceSourceActions
            disabled={busy}
            onPhoto={() => onPick('camera-photo')}
            onVideo={() => onPick('camera-video')}
            onLibrary={() => onPick('library')}
          />
        )}
        {/* Evidence is optional: this group only states the limits of what can be added. */}
        <FieldGroup name="evidence" label={t('Kết quả công việc')}>
          <Text color="$mobileTextSecondary" fontSize={11} lineHeight={16} textAlign="center">
            {t('Tối đa {0} tệp · Ảnh 10 MB · Video 50 MB', maxFiles)}
          </Text>
        </FieldGroup>
      </Stack>
      {error !== null && error !== undefined && (
        <ToastNotice tone="error" eventKey={error}>
          {errorText(error)}
        </ToastNotice>
      )}
      {completion}
      <ContentDialog title={t('Thay bằng chứng')} {...replaceDialog.dialog}>
        <EvidenceSourceActions
          disabled={busy}
          onPhoto={() => replaceDialog.choose('camera-photo')}
          onVideo={() => replaceDialog.choose('camera-video')}
          onLibrary={() => replaceDialog.choose('library')}
        />
      </ContentDialog>
    </Stack>
  );
}

function EvidenceSourceActions({
  disabled,
  onPhoto,
  onVideo,
  onLibrary,
}: {
  disabled: boolean;
  onPhoto: () => void;
  onVideo: () => void;
  onLibrary: () => void;
}) {
  const t = useUiText();
  return (
    <XStack gap={8} alignItems="stretch">
      {[
        { label: t('Chụp ảnh'), Icon: Camera, onPress: onPhoto },
        { label: t('Quay video'), Icon: Video, onPress: onVideo },
        { label: t('Thư viện'), Icon: Images, onPress: onLibrary },
      ].map(({ label, Icon, onPress }) => (
        <InteractionRow
          key={label}
          intent="outline"
          flex={1}
          minWidth={0}
          minHeight={92}
          paddingHorizontal={4}
          paddingVertical={12}
          borderRadius={14}
          borderWidth={1}
          borderColor="$mobileBorderMuted"
          backgroundColor="$surfaceWhiteThemed"
          flexDirection="column"
          alignItems="center"
          justifyContent="center"
          gap={8}
          disabled={disabled}
          accessibilityLabel={label}
          onPress={onPress}
        >
          <Stack width={36} height={36} alignItems="center" justifyContent="center" aria-hidden>
            <Icon size={18} strokeWidth={2.5} color="$actionTextThemed" />
          </Stack>
          <Text fontSize={12} lineHeight={18} fontWeight="bold" textAlign="center" color="$mobileTextPrimary">
            {label}
          </Text>
        </InteractionRow>
      ))}
    </XStack>
  );
}
