import type { FileInput, MultipartPort } from '@repo/shared/platform';
export const browserMultipart: MultipartPort = {
  async build(parts, signal) {
    signal?.throwIfAborted();
    const data = new FormData();
    for (const part of parts) {
      if (part.kind === 'text') data.append(part.name, part.value);
      else if (part.kind === 'json')
        data.append(part.name, new Blob([JSON.stringify(part.value)], { type: 'application/json' }));
      else {
        if (part.file.kind !== 'blob') throw new Error('Browser upload requires a selected file');
        data.append(part.name, part.file.blob, part.file.name);
      }
    }
    return data;
  },
};
export function saveGuestAttachment(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createMessageId(): string {
  return crypto.randomUUID();
}
export function filesFromInput(files: FileList | null): FileInput[] {
  return Array.from(files ?? [], (blob) => ({
    kind: 'blob' as const,
    blob,
    name: blob.name,
    mediaType: blob.type,
    size: blob.size,
  }));
}

/** Caller releases previews when an attachment or session leaves the screen. */
export function createAttachmentPreview(blob: Blob): { url: string; dispose(): void } {
  const url = URL.createObjectURL(blob);
  let disposed = false;
  return {
    url,
    dispose() {
      if (!disposed) {
        disposed = true;
        URL.revokeObjectURL(url);
      }
    },
  };
}
