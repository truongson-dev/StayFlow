import type { PropsWithChildren } from 'react';
import { useFonts } from 'expo-font';
import { RobotoCondensed_400Regular } from '@expo-google-fonts/roboto-condensed/400Regular';
import { RobotoCondensed_500Medium } from '@expo-google-fonts/roboto-condensed/500Medium';
import { RobotoCondensed_600SemiBold } from '@expo-google-fonts/roboto-condensed/600SemiBold';
import { RobotoCondensed_700Bold } from '@expo-google-fonts/roboto-condensed/700Bold';

export function FontLoader({ children }: PropsWithChildren) {
  const [loaded, error] = useFonts({
    RobotoCondensed_400Regular,
    RobotoCondensed_500Medium,
    RobotoCondensed_600SemiBold,
    RobotoCondensed_700Bold,
  });
  if (error) throw error;
  return loaded ? children : null;
}
