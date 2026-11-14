import { Button, Text, XStack, YStack, Volume2 } from '@di/ui';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { OperationError } from '@/widgets/operation-feedback';
import { translateUi } from '@/shared/lib';
export interface NotificationPreferencesProps {
  enabled: boolean;
  busy: boolean;
  error: unknown;
  setEnabled(value: boolean): Promise<boolean>;
  test(): Promise<unknown>;
}
export function NotificationPreferences({ onClose, ...props }: NotificationPreferencesProps & { onClose: () => void }) {
  return (
    <ContentDialog
      title={translateUi('Âm thanh thông báo')}
      closePlacement="header"
      closeLabel={translateUi('Đóng')}
      onClose={() => {
        if (!props.busy) onClose();
      }}
    >
      <XStack gap={12} minHeight={48} alignItems="center">
        <Text flex={1} minWidth={0} variant="body">
          {translateUi('Phát âm thanh khi có thông báo mới')}
        </Text>
        <Button
          role="switch"
          aria-checked={props.enabled}
          aria-label={translateUi('Phát âm thanh khi có thông báo mới')}
          intent="ghost"
          iconOnly
          width={44}
          minWidth={44}
          minHeight={44}
          height={44}
          padding={0}
          borderRadius={10}
          disabled={props.busy}
          onPress={() => void props.setEnabled(!props.enabled)}
        >
          <XStack
            width={36}
            height={20}
            padding={2}
            borderRadius={10}
            backgroundColor={props.enabled ? '$operationsActionThemed' : '$operationsBorderThemed'}
            justifyContent={props.enabled ? 'flex-end' : 'flex-start'}
          >
            <YStack width={16} height={16} borderRadius={8} backgroundColor="$surfaceWhiteThemed" />
          </XStack>
        </Button>
      </XStack>
      <Button intent="ghost" alignSelf="flex-start" disabled={props.busy} onPress={() => void props.test()}>
        <Volume2 size={18} color="$actionTextThemed" />
        {translateUi('Nghe thử')}
      </Button>
      <OperationError error={props.error} />
    </ContentDialog>
  );
}
