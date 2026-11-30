// Native Image callbacks do not restart loads when a React callback changes.
// Use a DOM image for that SDK surface in this browser-only fixture.
import type { ImageProps } from 'react-native';
export * from 'react-native-web';
export function Image({ source, accessibilityLabel, onLoadEnd }: ImageProps) {
  const uri =
    typeof source === 'object' && !Array.isArray(source) ? ('uri' in source ? source.uri : undefined) : undefined;
  return (
    <img
      src={uri}
      alt={accessibilityLabel}
      onLoad={() => onLoadEnd?.()}
      style={{ width: '100%', aspectRatio: '1', borderRadius: 8 }}
    />
  );
}
