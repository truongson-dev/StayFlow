import { isWeb } from '../platform';
import { useControlFontScale } from './control-font-scale';
import { mobileControlMetrics } from '../mobile-control-metrics';
export function useControlGeometry() {
  const scale = useControlFontScale();
  const height = (base: number) => Math.max(base, Math.ceil(mobileControlMetrics.lineHeight * scale + 12));
  return {
    height: isWeb ? undefined : height(mobileControlMetrics.button),
    fieldHeight: isWeb ? undefined : height(mobileControlMetrics.field),
  };
}
