import { YStack } from 'tamagui';

/** Inline browser playback; callers own authenticated loading and URL disposal. */
export function VideoPreview({ url, label, onError }: { url: string; label: string; onError: () => void }) {
  return (
    <YStack width={240} maxWidth="100%" borderRadius="$radius.surface" overflow="hidden" backgroundColor="$subtle">
      <video
        src={url}
        aria-label={label}
        controls
        playsInline
        preload="auto"
        onError={onError}
        style={{ display: 'block', width: '100%', maxHeight: 320, aspectRatio: '3 / 2', objectFit: 'contain' }}
      />
    </YStack>
  );
}
