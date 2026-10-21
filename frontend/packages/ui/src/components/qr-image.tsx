import { useMemo } from 'react';
import { BarcodeFormat, EncodeHintType, QRCodeWriter } from '@zxing/library';
import { YStack } from 'tamagui';
import { SvgAsset } from './svg-asset';

/** Encodes response data locally on web and native; it never sends the value to a server. */
export function QrImage({ value, size = 200, label }: { value: string; size?: number; label: string }) {
  const asset = useMemo(() => {
    const matrix = new QRCodeWriter().encode(
      value,
      BarcodeFormat.QR_CODE,
      0,
      0,
      new Map([[EncodeHintType.CHARACTER_SET, 'UTF-8']]),
    );
    const width = matrix.getWidth();
    const height = matrix.getHeight();
    const cells: string[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (matrix.get(x, y)) cells.push(`M${x} ${y}h1v1h-1z`);
      }
    }
    const xml = `<svg shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${size}" height="${size}"><path fill="white" d="M0 0h${width}v${height}H0z"/><path fill="black" d="${cells.join('')}"/></svg>`;
    return { xml, uri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`, width: size, height: size };
  }, [value, size]);
  return (
    <YStack width={size} maxWidth="100%">
      <SvgAsset asset={asset} width="100%" height={size} label={label} />
    </YStack>
  );
}
