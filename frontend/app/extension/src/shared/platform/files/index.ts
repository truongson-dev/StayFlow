import type { FileInput, MultipartPort } from '@repo/shared/platform';

export function browserFileInput(file: File): FileInput {
  return { kind: 'blob', blob: file, name: file.name, mediaType: file.type, size: file.size };
}

export function createBrowserMultipartPort(): MultipartPort {
  return {
    async build(parts, signal) {
      signal?.throwIfAborted();
      const body = new FormData();
      for (const part of parts) {
        signal?.throwIfAborted();
        if (part.kind === 'text') {
          body.append(part.name, part.value);
        } else if (part.kind === 'json') {
          const json = JSON.stringify(part.value);
          if (json === undefined) throw new TypeError('Multipart JSON part must be serializable.');
          body.append(part.name, new Blob([json], { type: 'application/json' }), 'payload.json');
        } else {
          const file = part.file;
          if (file.kind !== 'blob') throw new TypeError('Browser uploads require a Blob or File.');
          if (file.size !== file.blob.size) throw new TypeError('Upload file size does not match its metadata.');
          body.append(part.name, file.blob.slice(0, file.size, file.mediaType), file.name);
        }
      }
      signal?.throwIfAborted();
      return body;
    },
  };
}

/** Owns the browser picker lifecycle; screen code only receives upload data. */
export function pickBrowserFile(accept: string, signal?: AbortSignal): Promise<FileInput | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    const finish = (file: FileInput | null) => {
      input.onchange = null;
      input.oncancel = null;
      signal?.removeEventListener('abort', cancel);
      resolve(file);
    };
    const cancel = () => finish(null);
    input.onchange = () => finish(input.files?.[0] ? browserFileInput(input.files[0]) : null);
    input.oncancel = cancel;
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      input.click();
    } catch (error) {
      signal?.removeEventListener('abort', cancel);
      input.onchange = null;
      input.oncancel = null;
      reject(error);
    }
  });
}
