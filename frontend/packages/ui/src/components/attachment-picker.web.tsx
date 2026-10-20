import { useId, useRef } from 'react';
import { Button as TamaguiButton, styled, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { Images, Plus, Play, Video, X } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { disabledTouch, insetFocus } from './interaction-feedback';

const ThumbnailAction = styled(TamaguiButton, {
  name: 'UIAttachmentThumbnail',
  unstyled: true,
  flex: 1,
  minWidth: 48,
  height: 48,
  minHeight: 48,
  padding: 0,
  borderWidth: 1,
  borderColor: '$borderColor',
  borderRadius: '$field',
  backgroundColor: '$subtle',
  overflow: 'hidden',
  alignItems: 'center',
  justifyContent: 'center',
  hoverStyle: { opacity: 0.9 },
  pressStyle: { opacity: 0.8 },
  focusVisibleStyle: insetFocus,
  disabledStyle: { opacity: 0.5, ...disabledTouch },
});

export interface AttachmentPickerItem {
  name: string;
  url?: string;
  mediaType: string;
  sizeBytes?: number;
}

export interface AttachmentPickerProps {
  attachments: readonly AttachmentPickerItem[];
  disabled: boolean;
  accept: string;
  hint: string;
  onFiles: (files: FileList | null) => void;
  onRemove: (index: number) => void;
  compact?: boolean;
  /** Reuse the native chooser while the caller presents a bounded attachment gallery. */
  triggerOnly?: boolean;
  onPreview?: (index: number) => void;
  onOpenAll?: () => void;
  /** Already translated file-selection validation; policy belongs to the caller. */
  error?: string;
}

/** Browser file selection and previews. The caller owns validation and upload. */
export function AttachmentPicker({
  attachments,
  disabled,
  accept,
  hint,
  onFiles,
  onRemove,
  compact = false,
  triggerOnly = false,
  onPreview,
  onOpenAll,
  error,
}: AttachmentPickerProps) {
  const t = useUiText();
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const describedBy = [`${id}-hint`, error ? `${id}-error` : undefined].filter(Boolean).join(' ');
  const input = (
    <input
      ref={picker}
      id={id}
      type="file"
      multiple
      accept={accept}
      aria-label={t('Ảnh hoặc video')}
      aria-describedby={describedBy}
      aria-invalid={error ? true : undefined}
      disabled={disabled}
      style={{ display: 'none' }}
      onChange={(event) => {
        onFiles(event.currentTarget.files);
        event.currentTarget.value = '';
      }}
    />
  );
  const validation = error ? (
    <Text id={`${id}-error`} role="alert" variant="caption" color="$actionDanger">
      {error}
    </Text>
  ) : null;

  if (triggerOnly) {
    return (
      <YStack minWidth={0}>
        <Button
          type="button"
          intent="outline"
          iconOnly
          disabled={disabled}
          aria-label={t('Thêm ảnh hoặc video')}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onPress={() => picker.current?.click()}
        >
          <Plus color="$actionTextThemed" />
        </Button>
        <Text id={`${id}-hint`} display="none">
          {hint}
        </Text>
        {error && (
          <Text id={`${id}-error`} display="none">
            {error}
          </Text>
        )}
        {input}
      </YStack>
    );
  }

  if (compact) {
    // Never hide files unless the caller provides an action opening all of them.
    const hasGallery = attachments.length > 2 && !!onOpenAll;
    const visible = hasGallery ? attachments.slice(0, 2) : attachments;
    return (
      <YStack gap="$xs" minWidth={0}>
        <XStack gap="$sm" minWidth={0} alignItems="center">
          <YStack flex={1} minWidth={0} gap="$xs">
            {visible.length > 0 && (
              <XStack gap="$sm" flexWrap="wrap" minWidth={0}>
                {visible.map((file, index) => (
                  <YStack key={`${file.name}-${index}`} flex={1} minWidth={96} gap="$xs">
                    <XStack alignItems="center" minWidth={0}>
                      <ThumbnailAction
                        type="button"
                        aria-label={t('Xem tệp {0}', file.name)}
                        disabled={disabled || !onPreview}
                        onPress={() => onPreview?.(index)}
                      >
                        {file.url && file.mediaType.startsWith('image/') ? (
                          <img src={file.url} alt="" width="100%" height={48} style={{ objectFit: 'cover' }} />
                        ) : file.url && file.mediaType.startsWith('video/') ? (
                          <video
                            src={file.url}
                            aria-hidden
                            tabIndex={-1}
                            width="100%"
                            height={48}
                            muted
                            playsInline
                            preload="metadata"
                            style={{ objectFit: 'cover' }}
                          />
                        ) : file.mediaType.startsWith('video/') ? (
                          <Video color="$actionTextThemed" aria-hidden />
                        ) : (
                          <Images color="$actionTextThemed" aria-hidden />
                        )}
                      </ThumbnailAction>
                      <Button
                        type="button"
                        intent="ghost"
                        iconOnly
                        aria-label={t('Bỏ tệp {0}', file.name)}
                        disabled={disabled}
                        onPress={() => onRemove(index)}
                      >
                        <X color="$actionTextThemed" />
                      </Button>
                    </XStack>
                    <XStack gap="$xs" alignItems="center" minWidth={0}>
                      {file.mediaType.startsWith('video/') ? (
                        <Video size={14} color="$muted" aria-hidden />
                      ) : (
                        <Images size={14} color="$muted" aria-hidden />
                      )}
                      <Text asChild variant="caption" numberOfLines={1} flex={1} minWidth={0}>
                        <span title={file.name}>{file.name}</span>
                      </Text>
                      {file.sizeBytes !== undefined && (
                        <Text variant="caption" muted>
                          {Math.ceil(file.sizeBytes / 1024)} KB
                        </Text>
                      )}
                    </XStack>
                  </YStack>
                ))}
              </XStack>
            )}
            <Text id={`${id}-hint`} variant="caption" muted>
              {hint}
            </Text>
          </YStack>
          <YStack gap={0} alignSelf="center">
            <Button
              type="button"
              intent="outline"
              iconOnly
              disabled={disabled}
              aria-label={t('Thêm ảnh hoặc video')}
              aria-describedby={describedBy}
              aria-invalid={error ? true : undefined}
              onPress={() => picker.current?.click()}
            >
              <Plus color="$actionTextThemed" />
            </Button>
            {hasGallery && (
              <Button
                type="button"
                intent="ghost"
                iconOnly
                disabled={disabled}
                aria-label={t('Xem tất cả {0} tệp', attachments.length)}
                onPress={onOpenAll}
              >
                +{attachments.length - visible.length}
              </Button>
            )}
          </YStack>
        </XStack>
        {validation}
        {input}
      </YStack>
    );
  }
  return (
    <YStack
      gap="$md"
      padding="$md"
      backgroundColor="$subtle"
      borderRadius="$radius.surface"
      borderWidth={1}
      borderColor="$borderColor"
    >
      <XStack gap="$sm" alignItems="center" flexWrap="wrap">
        <XStack flex={1} gap="$sm" alignItems="center">
          <YStack gap="$xs">
            <Text variant="label">{t('Ảnh / video')}</Text>
            <Text variant="caption" muted>
              {t('Không bắt buộc')}
            </Text>
          </YStack>
        </XStack>
        <Button
          intent="outline"
          disabled={disabled}
          aria-label={t('Thêm ảnh hoặc video')}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onPress={() => picker.current?.click()}
        >
          <Plus color="$actionTextThemed" />
          {t('Thêm tệp')}
        </Button>
      </XStack>
      {attachments.length > 0 && (
        <XStack gap="$sm" flexWrap="wrap">
          {attachments.map((file, index) => (
            <YStack
              key={`${file.name}-${index}`}
              width={88}
              borderRadius="$field"
              overflow="hidden"
              backgroundColor="$background"
              borderWidth={1}
              borderColor="$borderColor"
            >
              <YStack height={80} overflow="hidden" justifyContent="center">
                {file.url && file.mediaType.startsWith('image/') ? (
                  <img src={file.url} alt={file.name} width={88} height={80} style={{ objectFit: 'cover' }} />
                ) : file.url && file.mediaType.startsWith('video/') ? (
                  <video
                    src={file.url}
                    aria-label={file.name}
                    width={88}
                    height={80}
                    muted
                    playsInline
                    preload="metadata"
                    style={{ objectFit: 'cover' }}
                  />
                ) : (
                  <Text variant="caption" numberOfLines={2}>
                    {file.name}
                  </Text>
                )}
              </YStack>
              <XStack alignItems="center" justifyContent="space-between" paddingLeft="$sm">
                {file.mediaType.startsWith('video/') ? (
                  <Play size={14} color="$muted" />
                ) : (
                  <Text variant="caption" muted>
                    {t('Ảnh')}
                  </Text>
                )}
                <Button
                  intent="ghost"
                  iconOnly
                  aria-label={t('Bỏ tệp {0}', file.name)}
                  disabled={disabled}
                  onPress={() => onRemove(index)}
                >
                  <X color="$actionTextThemed" />
                </Button>
              </XStack>
            </YStack>
          ))}
        </XStack>
      )}
      <Text id={`${id}-hint`} variant="caption" muted>
        {hint}
      </Text>
      {validation}
      {input}
    </YStack>
  );
}
