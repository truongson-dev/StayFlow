import { createContext, useContext } from 'react';
import type { TamaguiElement } from '../primitives';

/** A vertical band of the window, in window coordinates: the part of the screen a revealed view must stay inside. */
export interface ScrollRevealBand {
  top: number;
  bottom: number;
}

export interface ScrollRevealOptions {
  /** Keep the view inside this band as well as inside the scroll area (something is drawn over the rest). */
  band?: ScrollRevealBand;
  /** `false` jumps at once; the default animates. */
  animated?: boolean;
}

/** Scrolls a field's view into the visible part of the screen or dialog that hosts a form (native only). */
export interface FormScrollHostValue {
  reveal: (view: TamaguiElement | null, options?: ScrollRevealOptions) => void;
}

export const FormScrollHostContext = createContext<FormScrollHostValue | null>(null);

export function useFormScrollHost() {
  return useContext(FormScrollHostContext);
}
