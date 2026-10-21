import { useEffect } from 'react';
import { trackInputModality } from './lib/focus-modality';

/**
 * Web-only: follow the last input modality on `<html>` and retract the focus ring paint after a pointer press
 * (see `lib/focus-modality.ts`). Rings use `calc(<width> * var(--di-focus-ring-scale, 1))`.
 */
export function FocusModality() {
  useEffect(() => trackInputModality(), []);
  return <style>{`:root[data-di-input='pointer'] { --di-focus-ring-scale: 0; }`}</style>;
}
