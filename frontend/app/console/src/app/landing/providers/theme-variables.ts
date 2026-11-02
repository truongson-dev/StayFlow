import type { CSSProperties } from 'react';

/**
 * Website-owned color roles, spread after the shared marketing variables so they win.
 * `--brand-ink` is the brand teal used as text: the brand primary only reaches 3.4:1 on the dark page, so dark uses the
 * lighter accent. Every value is >= 4.5:1 on the surfaces it is drawn on (page, soft brand fill, dark footer).
 * `--tone-*` color the feature icons (`data-tone` in global.css): each is >= 4.5:1 on the page and on its own 12% tint.
 */
export const websiteThemeVariables: Record<'light' | 'dark', CSSProperties> = {
  light: {
    '--marketing-faint': '#66707a',
    '--brand-ink': '#186e88',
    '--brand-ink-hover': '#0f4a5d',
    '--footer-link-hover': '#9fdbe9',
    '--tone-teal': '#186e88',
    '--tone-blue': '#1d5fd1',
    '--tone-amber': '#9a5700',
    '--tone-green': '#1b7a3e',
    '--tone-violet': '#6a3fd0',
    '--tone-rose': '#bf2f56',
  } as CSSProperties,
  dark: {
    '--marketing-faint': '#8a8a90',
    '--brand-ink': '#79c6da',
    '--brand-ink-hover': '#bfe8f2',
    '--footer-link-hover': '#9fdbe9',
    '--tone-teal': '#79c6da',
    '--tone-blue': '#8db4ff',
    '--tone-amber': '#f0b45c',
    '--tone-green': '#7cd59b',
    '--tone-violet': '#b8a1ff',
    '--tone-rose': '#ff8fab',
  } as CSSProperties,
};
