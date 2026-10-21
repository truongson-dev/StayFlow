import { YStack } from 'tamagui';
import { Button } from './button';

export function CardActionsButton({
  label,
  onPress,
  expanded = false,
  controls,
}: {
  label: string;
  onPress: () => void;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <Button
      intent="ghost"
      iconOnly
      {...(expanded ? { backgroundColor: '$operationsInfoSurfaceThemed' } : {})}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={expanded}
      aria-controls={controls}
      onPress={onPress}
    >
      <YStack gap={3} alignItems="center" aria-hidden={true}>
        {[0, 1, 2].map((value) => (
          <YStack key={value} width={3} height={3} borderRadius={2} backgroundColor="$actionTextThemed" />
        ))}
      </YStack>
    </Button>
  );
}
