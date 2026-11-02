'use client';

import { useRef, type PropsWithChildren } from 'react';
import { StyleSheet } from 'react-native-web';
import { useServerInsertedHTML } from 'next/navigation';
import { UIProvider, type UITheme } from '@di/ui';
import { guestUIConfig } from '../config/ui';

/** The server and client share the same application-level @di/ui configuration. */
export function UIRegistry({ children, theme = 'light' }: PropsWithChildren<{ theme?: UITheme }>) {
  useNativeWebStyles();
  return (
    <UIProvider config={guestUIConfig} toastPlacement="top" theme={theme} iconStrokeWidth={2}>
      {children}
    </UIProvider>
  );
}

/**
 * The Tamagui provider streams the design system itself. react-native-web primitives such as Spinner fill a sheet of
 * their own, which reaches the server HTML only from here: without it they show unsized and still until hydration.
 */
function useNativeWebStyles() {
  const sent = useRef<string | null>(null);
  useServerInsertedHTML(() => {
    const { id, textContent } = StyleSheet.getSheet();
    if (textContent === sent.current) return null;
    // The client sheet adopts the first tag by its id; a later chunk only adds the rules rendered since.
    const first = sent.current === null;
    sent.current = textContent;
    return <style id={first ? id : undefined} dangerouslySetInnerHTML={{ __html: textContent }} />;
  });
}
