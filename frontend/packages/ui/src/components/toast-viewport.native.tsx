import { useContext } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { ToastViewport as Viewport, useWindowDimensions } from 'tamagui';
import type { ToastPlacement } from './toast';

export function ToastViewport({
  placement,
  label,
  name,
}: {
  placement: ToastPlacement;
  label: string;
  revision: number;
  name: string;
}) {
  const insets = useContext(SafeAreaInsetsContext);
  const { width } = useWindowDimensions();
  return (
    <Viewport
      name={name}
      multipleToasts
      label={label}
      position="absolute"
      top={placement === 'bottom-right' ? undefined : (insets?.top ?? 24) + 12}
      bottom={placement === 'bottom-right' ? (insets?.bottom ?? 0) + 12 : undefined}
      // The native focusable viewport occupies its full width. Keep its hit area
      // within the visible cards so adjacent page controls remain tappable.
      width={Math.min(400, Math.max(0, width - 32))}
      alignSelf={placement === 'top' ? 'center' : undefined}
      right={placement === 'top' ? undefined : 16}
      pointerEvents="box-none"
      alignItems="center"
      gap="$sm"
      zIndex={100000}
    />
  );
}
