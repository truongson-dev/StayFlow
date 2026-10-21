import { Image, XStack, YStack } from 'tamagui';
import { Button } from './button';
import { Text } from './typography';
import { Eye, Play } from '../icons';

interface AttachmentTileProps {
  appearance?: 'card' | 'preview' | 'gallery' | 'conversation' | 'thumbnail' | 'inline';
  name: string;
  detail: string;
  kind: 'image' | 'video';
  thumbnail?: string;
  actionLabel: string;
  loading?: boolean;
  onOpen: () => void;
}

/** Media presentation only; callers own authenticated loading and object URLs. */
export function AttachmentTile({
  name,
  detail,
  kind,
  thumbnail,
  actionLabel,
  loading,
  onOpen,
  appearance = 'card',
}: AttachmentTileProps) {
  if (appearance === 'thumbnail')
    return (
      <Button
        intent="ghost"
        aria-label={`${actionLabel}: ${name}`}
        disabled={loading}
        onPress={onOpen}
        width="100%"
        flexShrink={0}
        minWidth={0}
        minHeight={124}
        height={124}
        padding={0}
        borderRadius={8}
        overflow="hidden"
        backgroundColor="$subtle"
        flexDirection="column"
        gap={0}
      >
        {thumbnail ? (
          <Image src={thumbnail} alt={name} width="100%" height={92} objectFit="cover" />
        ) : (
          <YStack height={92} width="100%" alignItems="center" justifyContent="center">
            {kind === 'video' ? <Play size={28} color="$primary" /> : <Eye size={28} color="$primary" />}
          </YStack>
        )}
        <XStack width="100%" minHeight={32} paddingHorizontal={6} gap={4} alignItems="center">
          {kind === 'video' && <Play size={14} color="$primary" />}
          <Text fontSize={11} numberOfLines={1} flex={1} minWidth={0} color="$muted">
            {detail}
          </Text>
        </XStack>
      </Button>
    );
  if (appearance === 'conversation')
    return (
      <YStack
        width={420}
        maxWidth="100%"
        minWidth={0}
        flexShrink={0}
        borderWidth={1}
        borderColor="$borderColor"
        borderRadius={12}
        overflow="hidden"
        backgroundColor="$background"
      >
        <Button
          intent="ghost"
          aria-label={`${actionLabel}: ${name}`}
          disabled={loading}
          onPress={onOpen}
          width="100%"
          height={260}
          padding={12}
          borderRadius={0}
          backgroundColor="$cardFooter"
        >
          <Image src={thumbnail} alt={name} width="100%" height={236} objectFit="contain" />
        </Button>
        <XStack paddingHorizontal={14} paddingVertical={10} gap={12} alignItems="center">
          <YStack flex={1} minWidth={0} gap={3}>
            <Text fontSize={12} fontWeight="500" numberOfLines={1}>
              {name}
            </Text>
            <Text muted fontSize={11}>
              {detail}
            </Text>
          </YStack>
          <Button intent="ghost" iconOnly aria-label={`${actionLabel}: ${name}`} onPress={onOpen}>
            <Eye color="$actionTextThemed" />
          </Button>
        </XStack>
      </YStack>
    );
  if (appearance === 'preview' || appearance === 'gallery' || appearance === 'inline')
    return (
      <Button
        intent="ghost"
        aria-label={`${actionLabel}: ${name}`}
        disabled={loading}
        onPress={onOpen}
        width={appearance === 'gallery' ? '100%' : appearance === 'inline' ? 52 : 240}
        maxWidth="100%"
        height={appearance === 'gallery' ? 200 : appearance === 'inline' ? 52 : 160}
        minHeight={appearance === 'gallery' ? 200 : appearance === 'inline' ? 52 : 160}
        flexShrink={0}
        padding={0}
        borderRadius="$radius.surface"
        overflow="hidden"
        backgroundColor="$subtle"
      >
        {thumbnail ? (
          <Image
            src={thumbnail}
            alt={name}
            width="100%"
            height={appearance === 'gallery' ? 200 : appearance === 'inline' ? 52 : 160}
            objectFit={appearance === 'gallery' ? 'contain' : 'cover'}
          />
        ) : kind === 'video' ? (
          <Play size={32} color="$primary" />
        ) : (
          <Eye size={32} color="$primary" />
        )}
      </Button>
    );
  return (
    <YStack
      flex={1}
      minWidth={0}
      borderWidth={1}
      borderColor="$operationsBorderThemed"
      borderRadius={12}
      overflow="hidden"
      backgroundColor="$surfaceWhiteThemed"
    >
      <Button
        intent="ghost"
        aria-label={`${actionLabel}: ${name}`}
        disabled={loading}
        onPress={onOpen}
        width="100%"
        height={112}
        padding={0}
        borderRadius={0}
        backgroundColor="$operationsInfoSurfaceThemed"
      >
        {thumbnail ? (
          <Image src={thumbnail} width="100%" height={112} objectFit="cover" />
        ) : (
          <YStack
            width={48}
            height={48}
            borderRadius="$circle"
            backgroundColor="$surfaceWhiteThemed"
            alignItems="center"
            justifyContent="center"
          >
            {kind === 'video' ? (
              <Play size={28} color="$operationsAccentThemed" />
            ) : (
              <Eye size={28} color="$operationsAccentThemed" />
            )}
          </YStack>
        )}
      </Button>
      <YStack padding={10} gap={4}>
        <Text fontSize={12} lineHeight={16} fontWeight="600" numberOfLines={1}>
          {name}
        </Text>
        <XStack justifyContent="space-between" alignItems="center" gap={6} flexWrap="wrap">
          <Text fontSize={11} lineHeight={16} color="$operationsTextMutedThemed" flex={1}>
            {detail}
          </Text>
          <Button intent="link" disabled={loading} onPress={onOpen}>
            {actionLabel}
          </Button>
        </XStack>
      </YStack>
    </YStack>
  );
}
