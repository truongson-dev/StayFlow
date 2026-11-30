import { createContext } from 'react';

/** Presentation settings only; no application state or business dependencies. */
export const DesktopAppearanceContext = createContext<'default' | 'comfortable'>('default');
export const OverlayControlContext = createContext(false);
/** Criteria moved off a toolbar retain a visible name even when a specific option is selected. */
export const FilterLabelsContext = createContext(false);

export type ControlDensity = 'default' | 'compact' | 'comfortable';
export const ControlDensityContext = createContext<ControlDensity>('default');
