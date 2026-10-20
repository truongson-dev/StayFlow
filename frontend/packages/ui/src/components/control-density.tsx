import { useContext, type ReactNode } from 'react';
import { mobileControlMetrics } from '../mobile-control-metrics';
import { isWeb, useMedia } from 'tamagui';
import { ControlDensityContext, OverlayControlContext, type ControlDensity } from '../presentation-context';
import { useControlFontScale } from './control-font-scale';

export type { ControlDensity } from '../presentation-context';

/** Opt-in control geometry; forms and existing consumers retain their presentation by default. */
export function ControlDensityProvider({ density, children }: { density: ControlDensity; children: ReactNode }) {
  return <ControlDensityContext.Provider value={density}>{children}</ControlDensityContext.Provider>;
}

export function useControlDensity(): ControlDensity {
  const density = useContext(ControlDensityContext);
  const overlay = useContext(OverlayControlContext);
  return overlay ? 'comfortable' : density;
}

/** Compact desktop controls grow to the shared 44px target on a narrow screen or coarse pointer. */
export function useControlGeometry() {
  const density = useControlDensity();
  const media = useMedia();
  const height =
    density === 'default' ? undefined : density === 'compact' && isWeb && !media.compact && !media.touch ? 40 : 44;
  const fontScale = useControlFontScale();
  // Respect accessibility text sizing without scaling icons, navigation or desktop controls.
  const nativeHeight = (base: number) => Math.max(base, Math.ceil(mobileControlMetrics.lineHeight * fontScale + 12));
  return {
    density,
    height: isWeb ? height : nativeHeight(mobileControlMetrics.button),
    fieldHeight: isWeb ? height : nativeHeight(mobileControlMetrics.field),
    actionHeight: isWeb ? height : nativeHeight(mobileControlMetrics.primaryAction),
  };
}
