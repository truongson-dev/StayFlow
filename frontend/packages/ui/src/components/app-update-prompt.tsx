import { useRef, useState, type ComponentRef } from 'react';
import { XStack, YStack, Tooltip } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { PickerPopover } from './picker-popover';
import { useUiText } from '../i18n';
import { ArrowRight, Download, RefreshCw, X } from '../icons';

/**
 * Presentation only, used by the Console: an opt-in popover from the navigation, never opened automatically. Mobile and
 * the extension, whose installs need the user's own steps, show AppUpdateBanner (a slim, non-blocking bar the user
 * closes per release) and AppUpdateCard in Settings instead (app-update-notice.tsx).
 */
export function AppUpdatePrompt({
  action,
  version,
  notes,
  busy,
  error,
  inline = false,
  onApply,
  onOpen,
}: {
  action: 'reload' | 'download' | 'restart' | 'store';
  version?: string;
  notes?: string;
  busy: boolean;
  error?: 'busy' | 'failed' | null;
  inline?: boolean;
  onApply: () => void;
  onOpen?: () => void;
}) {
  const t = useUiText();
  const label = t('Có bản mới');
  const title = t('Có bản cập nhật mới');
  const ActionIcon = action === 'store' ? ArrowRight : action === 'download' ? Download : RefreshCw;
  const description = t(
    action === 'reload'
      ? 'Lưu công việc đang làm trước khi tải lại.'
      : action === 'restart'
        ? 'Lưu công việc đang làm trước khi khởi động lại.'
        : action === 'store'
          ? 'Mở cửa hàng để cập nhật phiên bản mới.'
          : 'Tải bản mới và tiếp tục làm việc.',
  );
  const actionLabel = t(
    action === 'reload'
      ? 'Tải lại'
      : action === 'restart'
        ? 'Khởi động lại'
        : action === 'store'
          ? 'Mở App Store'
          : 'Cập nhật',
  );
  const laterLabel = t('Để sau');
  const errorText =
    error === 'busy'
      ? t('Hãy kết thúc thao tác đang chạy rồi thử lại.')
      : error
        ? t('Chưa thể cập nhật. Vui lòng thử lại.')
        : null;
  const [open, setOpen] = useState(false);
  const anchor = useRef<ComponentRef<typeof Button>>(null);
  const trigger = (
    <Button
      ref={anchor}
      intent="ghost"
      iconOnly={!inline}
      minWidth={44}
      height={44}
      paddingHorizontal={inline ? 4 : 0}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
      onPress={() => {
        onOpen?.();
        setOpen(!open);
      }}
    >
      {inline ? (
        <Text color="$actionTextThemed" fontSize={13}>
          {label} ›
        </Text>
      ) : (
        <XStack width={24} height={24} alignItems="center" justifyContent="center">
          <RefreshCw size={20} color="$actionTextThemed" />
          <YStack
            width={6}
            height={6}
            borderRadius={3}
            backgroundColor="$actionTextThemed"
            marginLeft={-4}
            marginTop={-20}
            aria-hidden
          />
        </XStack>
      )}
    </Button>
  );
  return (
    <>
      {inline ? (
        trigger
      ) : (
        <Tooltip delay={300}>
          <Tooltip.Trigger asChild>{trigger}</Tooltip.Trigger>
          <Tooltip.Content padding={8}>
            <Tooltip.Arrow />
            <Text fontSize={12}>{label}</Text>
          </Tooltip.Content>
        </Tooltip>
      )}
      <PickerPopover
        open={open}
        anchor={anchor}
        label={title}
        onDismiss={() => {
          if (!busy) setOpen(false);
        }}
      >
        <YStack gap={20} padding={8}>
          <XStack gap={10} alignItems="flex-start">
            <YStack
              width={40}
              height={40}
              borderRadius={12}
              backgroundColor="$subtle"
              alignItems="center"
              justifyContent="center"
              flexShrink={0}
              aria-hidden
            >
              <RefreshCw size={24} color="$actionTextThemed" />
            </YStack>
            <YStack flex={1} minWidth={0} gap={4}>
              <Text fontWeight="700" fontSize={16} lineHeight={22}>
                {title}
              </Text>
              <Text muted fontSize={13} lineHeight={19}>
                {t('Sẵn sàng khi bạn cần')}
              </Text>
              {version && (
                <Text muted fontSize={12} lineHeight={18}>
                  {t('Phiên bản {0}', version)}
                </Text>
              )}
            </YStack>
            <Button
              intent="ghost"
              iconOnly
              width={28}
              height={28}
              minWidth={28}
              padding={0}
              aria-label={t('Đóng')}
              disabled={busy}
              onPress={() => setOpen(false)}
            >
              <X size={18} />
            </Button>
          </XStack>
          <YStack gap={8}>
            {notes && (
              <Text muted fontSize={14} lineHeight={21}>
                {notes}
              </Text>
            )}
            <Text muted fontSize={14} lineHeight={21}>
              {description}
            </Text>
          </YStack>
          {errorText && (
            <Text color="$danger" fontSize={13} role="alert">
              {errorText}
            </Text>
          )}
          <XStack gap={12} justifyContent="flex-end" alignItems="center">
            <Button intent="ghost" disabled={busy} onPress={() => setOpen(false)}>
              {laterLabel}
            </Button>
            <Button disabled={busy} onPress={onApply}>
              <ActionIcon size={16} color="$primaryForeground" />
              {actionLabel}
            </Button>
          </XStack>
        </YStack>
      </PickerPopover>
    </>
  );
}
