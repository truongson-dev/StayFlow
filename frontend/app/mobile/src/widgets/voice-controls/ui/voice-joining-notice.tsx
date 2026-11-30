import { Spinner, Stack, Text } from '@di/ui';
import { useMobileText } from '../../../shared/lib';

/** What the conversation shows while the walkie-talkie is being joined, so an empty channel is not mistaken for broken. */
export function VoiceJoiningNotice() {
  const { t } = useMobileText();
  return (
    <Stack
      backgroundColor="$subtle"
      borderRadius={16}
      paddingVertical={28}
      paddingHorizontal={16}
      alignItems="center"
      gap={14}
      accessibilityLiveRegion="polite"
    >
      <Spinner size="large" color="$primary" />
      <Text fontSize={17} lineHeight={24} color="$mobileMessageMeta">
        {t('Đang kết nối bộ đàm…')}
      </Text>
    </Stack>
  );
}
