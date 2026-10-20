import { useMemo } from 'react';
import { View } from 'react-native';
import { SvgCss } from 'react-native-svg/css';

import { originViewBox } from './svg-origin';
import type { SvgAssetProps } from './svg-asset.types';

export function SvgAsset({ asset, width = asset.width, height = asset.height, label = '', testID }: SvgAssetProps) {
  const xml = useMemo(() => originViewBox(asset.xml), [asset.xml]);
  const svg = (fill: boolean) => (
    <SvgCss
      xml={xml}
      width={fill ? '100%' : width}
      height={fill ? '100%' : height}
      accessible={Boolean(label)}
      accessibilityLabel={label}
      testID={testID}
    />
  );
  // A percentage width follows the container and keeps the artwork ratio, as the web `height: auto` does.
  if (typeof width === 'string')
    return <View style={{ width, aspectRatio: asset.width / asset.height }}>{svg(true)}</View>;
  return svg(false);
}
