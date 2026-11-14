import { useMemo } from 'react';
import { Stack, SvgAsset, applicationColors, type SvgAssetSource } from '../../../shared/mobile-ui';
import { useMobileIconFrame } from '../../../shared/lib';

const appearances = {
  room: { surface: '$mobileIconSurface', color: 'actionTextThemed' },
  supplies: { surface: '$blue2', color: 'actionTextThemed' },
  maintenance: { surface: '$operationsWarningSurfaceThemed', color: 'actionWarningTextThemed' },
  internal: { surface: '$operationsSuccessSurfaceThemed', color: 'operationsSuccessTextThemed' },
} as const;

// Front-facing double bed; the other task glyphs keep their existing SVG geometry.
const bedXml =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#186E88" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M12 4v6M2 16h20"/></svg>';

/** Keep the existing 24px icon footprint so the task card layout stays unchanged. */
export function TaskCardIcon({
  kind,
  asset,
  framed = true,
  size = 24,
}: {
  kind: keyof typeof appearances;
  asset?: SvgAssetSource;
  framed?: boolean;
  size?: number;
}) {
  const appearance = appearances[kind];
  const { color: themeColor, darkFrame } = useMobileIconFrame(appearance.color);
  // Keep the existing light blue; dark mode uses the brighter semantic theme ink.
  const color = kind === 'supplies' && themeColor === applicationColors.actionTextThemed ? '#2563EB' : themeColor;
  const tintedAsset = useMemo<SvgAssetSource>(() => {
    const xml = (asset?.xml ?? bedXml).replace(/#186e88|#16a34a/gi, color);
    return {
      xml,
      width: asset?.width ?? 24,
      height: asset?.height ?? 24,
      get uri() {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
      },
    };
  }, [asset, color]);
  if (!framed) return <SvgAsset asset={tintedAsset} width={size} height={size} />;
  return (
    <Stack
      width={size}
      height={size}
      flexShrink={0}
      borderRadius="$circle"
      borderWidth={0.5}
      borderColor="$mobileBorderMuted"
      backgroundColor={appearance.surface}
      alignItems="center"
      justifyContent="center"
      aria-hidden
      $theme-dark={darkFrame}
    >
      <SvgAsset asset={tintedAsset} width={Math.round((size * 2) / 3)} height={Math.round((size * 2) / 3)} />
    </Stack>
  );
}
