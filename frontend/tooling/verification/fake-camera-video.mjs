import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

/** A local Y4M camera file for Chromium's native media path. The caller supplies synthetic QR payloads only. */
export async function writeQrCameraVideo(path, sequence) {
  const { QRCodeWriter, BarcodeFormat, EncodeHintType } = createRequire(resolve('packages/ui/package.json'))(
    '@zxing/library',
  );
  const output = [Buffer.from('YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420jpeg\n')];
  for (const { payload, frames } of sequence) {
    const luminance = Buffer.alloc(640 * 480, 235);
    if (payload) {
      const matrix = new QRCodeWriter().encode(
        payload,
        BarcodeFormat.QR_CODE,
        256,
        256,
        new Map([[EncodeHintType.CHARACTER_SET, 'UTF-8']]),
      );
      for (let row = 0; row < matrix.getHeight(); row++)
        for (let col = 0; col < matrix.getWidth(); col++)
          if (matrix.get(col, row)) luminance[(row + 112) * 640 + col + 192] = 16;
    }
    const frame = Buffer.concat([Buffer.from('FRAME\n'), luminance, Buffer.alloc((640 * 480) / 2, 128)]);
    for (let i = 0; i < frames; i++) output.push(frame);
  }
  await writeFile(path, Buffer.concat(output));
}
