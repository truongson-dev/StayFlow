import type { SvgAssetProps } from './svg-asset.types';

/** Render the original Penpot SVG without substituting a library glyph. */
export function SvgAsset({ asset, width = asset.width, height = asset.height, label = '', testID }: SvgAssetProps) {
  return (
    <img
      src={asset.uri}
      width={width}
      height={height}
      alt={label}
      data-testid={testID}
      style={{ display: 'block', maxWidth: '100%', ...(typeof width === 'string' ? { height: 'auto' } : {}) }}
    />
  );
}
