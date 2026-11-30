import type { FileInput, MultipartPort } from '@repo/shared/platform';
export const consoleMultipart: MultipartPort = {
  async build(parts, signal) {
    signal?.throwIfAborted();
    const body = new FormData();
    for (const part of parts) {
      if (part.kind === 'file') {
        if (part.file.kind !== 'blob') throw new Error('Browser file required');
        body.append(part.name, part.file.blob, part.file.name);
      } else if (part.kind === 'text') body.append(part.name, part.value);
      else body.append(part.name, new Blob([JSON.stringify(part.value)], { type: 'application/json' }));
    }
    return body;
  },
};
export function consoleFiles(files: FileList | null): FileInput[] {
  return Array.from(files ?? []).map((blob) => ({
    kind: 'blob',
    blob,
    name: blob.name,
    size: blob.size,
    mediaType: blob.type,
  }));
}
export function saveConsoleFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createConsoleImagePreview(blob: Blob) {
  const url = URL.createObjectURL(blob);
  return { url, dispose: () => URL.revokeObjectURL(url) };
}

export async function readConsoleQrImage(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 1048576 || file.size === 0)
    throw new Error('QR_IMAGE_INVALID');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('QR_IMAGE_INVALID'));
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('QR_IMAGE_INVALID'));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  try {
    image.src = dataUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 2048 || image.naturalHeight > 2048)
      throw new Error('QR_IMAGE_INVALID');
    return dataUrl;
  } finally {
    image.src = '';
  }
}
