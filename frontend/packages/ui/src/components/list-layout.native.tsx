import { useEffect, useRef, type ReactNode } from 'react';
import type { ScrollView } from 'react-native';
import { YStack as Stack } from 'tamagui';
import { designTokens } from '../design-tokens';
import { ControlDensityProvider } from './control-density';
import { FormScrollView } from './form-scroll-view.native';

/** Fixed list tools under the app header; only results scroll. No data or navigation ownership. */
export function ListLayout({
  toolbar,
  children,
  resetKey,
  padding = designTokens.space.lg,
  gap = 10,
}: {
  toolbar?: ReactNode;
  children: ReactNode;
  resetKey?: string | number;
  padding?: number;
  gap?: number;
}) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [resetKey]);
  return (
    <ControlDensityProvider density="comfortable">
      <Stack flex={1} minHeight={0}>
        {toolbar && (
          <Stack paddingHorizontal={padding} paddingBottom={4} gap={4}>
            {toolbar}
          </Stack>
        )}
        <FormScrollView
          ref={scroll}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: padding, paddingBottom: 12 }}
        >
          <Stack gap={gap}>{children}</Stack>
        </FormScrollView>
      </Stack>
    </ControlDensityProvider>
  );
}
