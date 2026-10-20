import { XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { Camera, Video, Images } from '../icons';
import { useUiText } from '../i18n/use-ui-text';

export function MediaSourceActions({
  disabled,
  onPhoto,
  onVideo,
  onLibrary,
}: {
  disabled?: boolean;
  onPhoto(): void;
  onVideo(): void;
  onLibrary(): void;
}) {
  const t = useUiText();
  return (
    <XStack gap={8}>
      {[
        { label: t('Chụp ảnh'), Icon: Camera, press: onPhoto },
        { label: t('Quay video'), Icon: Video, press: onVideo },
        { label: t('Thư viện'), Icon: Images, press: onLibrary },
      ].map(({ label, Icon, press }) => (
        <Button
          key={label}
          flex={1}
          minWidth={0}
          height={82}
          padding={8}
          intent="outline"
          borderRadius={12}
          disabled={disabled}
          onPress={press}
          accessibilityLabel={label}
        >
          <YStack alignItems="center" gap={8}>
            <Icon size={22} color="$primary" />
            <Text fontSize={12} fontWeight="600">
              {label}
            </Text>
          </YStack>
        </Button>
      ))}
    </XStack>
  );
}
