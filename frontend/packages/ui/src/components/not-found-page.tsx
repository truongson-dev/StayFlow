import { YStack } from 'tamagui';
import { ArrowRight } from '../icons';
import { GateArtwork } from './gate-artwork';
import { Button } from './button';
import { Text } from './typography';

export function NotFoundPage({
  heading,
  body,
  homeLabel,
  onHome,
}: {
  heading: string;
  body: string;
  homeLabel: string;
  onHome(): void;
}) {
  return (
    <YStack minHeight="100dvh" backgroundColor="$operationsSurfaceSubtleThemed">
      <YStack paddingHorizontal={44} paddingTop={28} $compact={{ paddingHorizontal: 20, paddingTop: 24 }}>
        <Text color="$primary" fontSize={28} fontWeight="700" lineHeight={34}>
          StayFlow
        </Text>
      </YStack>
      <YStack role="main" flex={1} justifyContent="center" alignItems="center" padding={24} paddingBottom={84} gap={14}>
        <YStack width="100%" maxWidth={600}>
          <GateArtwork kind="not-found" />
        </YStack>
        <YStack alignItems="center" gap={14}>
          <Text
            role="heading"
            aria-level={1}
            margin={0}
            fontSize={32}
            lineHeight={40}
            fontWeight="700"
            textAlign="center"
            $compact={{ fontSize: 26, lineHeight: 34 }}
          >
            {heading}
          </Text>
          <Text fontSize={16} lineHeight={26} muted textAlign="center">
            {body}
          </Text>
        </YStack>
        <Button
          height={48}
          borderRadius={10}
          marginTop={14}
          paddingHorizontal={26}
          minWidth={187}
          fontSize={15}
          fontWeight="600"
          onPress={onHome}
        >
          {homeLabel}
          <ArrowRight size={18} color="$primaryForeground" />
        </Button>
      </YStack>
    </YStack>
  );
}
