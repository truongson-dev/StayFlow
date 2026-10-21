import { useTheme } from 'tamagui';
import type { applicationColors } from './application-colors';

/** Resolve a semantic color for native SDK views that cannot consume Tamagui tokens. */
export function useApplicationColor(role: keyof typeof applicationColors): string {
  const theme = useTheme();
  return String(theme[role].val);
}
