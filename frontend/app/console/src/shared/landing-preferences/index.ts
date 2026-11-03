import { createContext, useContext } from 'react';
export type Theme = 'light' | 'dark';
export const ThemeContext = createContext<{
  theme: Theme;
  toggle: () => void;
  setTheme: (theme: Theme) => void;
} | null>(null);
export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('Missing website preferences');
  return value;
}
