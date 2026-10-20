import { useWindowDimensions } from 'react-native';

export function useControlFontScale(): number {
  return useWindowDimensions().fontScale;
}
