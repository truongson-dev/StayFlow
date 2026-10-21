import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { QrImage, UIProvider } from '../index';

describe('locally generated QR', () => {
  it.each([
    JSON.stringify({ accommodationId: 'hotel', code: 'AB12CD' }),
    'https://guest.example/checkin?accommodation=hotel',
    `https://guest.example/#access_token=eyJ.${'x'.repeat(900)}.signature`,
  ])('decodes the rendered SVG back to its original data', (value) => {
    const markup = renderToStaticMarkup(
      createElement(UIProvider, null, createElement(QrImage, { value, label: 'QR', size: 256 })),
    );
    const uri = /src="([^"]+)"/.exec(markup)![1]!;
    const xml = decodeURIComponent(uri.slice(uri.indexOf(',') + 1));
    const width = Number(/viewBox="0 0 (\d+)/.exec(xml)![1]);
    const scale = 6;
    const pixels = new Uint8ClampedArray(width * width * scale * scale).fill(255);
    const cells = [...xml.matchAll(/M(\d+) (\d+)h1v1h-1z/g)];
    for (const cell of cells)
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++)
          pixels[(Number(cell[2]) * scale + dy) * width * scale + Number(cell[1]) * scale + dx] = 0;
    const bitmap = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixels, width * scale, width * scale)));
    expect(new QRCodeReader().decode(bitmap).getText()).toBe(value);
    expect(markup).toContain('alt="QR"');
  });
});
