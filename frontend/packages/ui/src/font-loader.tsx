// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Ambient asset declarations must also load when consumers typecheck this source package.
/// <reference path="./assets.d.ts" />
import type { PropsWithChildren } from 'react';
import { operationsFontCSS } from './operations-fonts';

import regular from '@expo-google-fonts/roboto-condensed/400Regular/RobotoCondensed_400Regular.ttf?url';
import medium from '@expo-google-fonts/roboto-condensed/500Medium/RobotoCondensed_500Medium.ttf?url';
import semibold from '@expo-google-fonts/roboto-condensed/600SemiBold/RobotoCondensed_600SemiBold.ttf?url';
import bold from '@expo-google-fonts/roboto-condensed/700Bold/RobotoCondensed_700Bold.ttf?url';

const fontCSS = [
  [400, regular],
  [500, medium],
  [600, semibold],
  [700, bold],
]
  .map(
    ([weight, url]) =>
      `@font-face{font-family:"Roboto Condensed";font-weight:${weight};font-style:normal;font-display:swap;src:url("${url}") format("truetype")}`,
  )
  .join('\n');

export function FontLoader({ children }: PropsWithChildren) {
  return (
    <>
      <style>{fontCSS + '\n' + operationsFontCSS}</style>
      {children}
    </>
  );
}
