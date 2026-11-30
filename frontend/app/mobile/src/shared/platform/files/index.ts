import type { FileInput, MultipartPort } from '@repo/shared/platform';
import { File, Directory } from 'expo-file-system';

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw Object.assign(new Error('Upload preparation cancelled.'), { name: 'AbortError' });
  }
}

export function nativeFileInput(uri: string, metadata: { name?: string; mediaType?: string } = {}): FileInput {
  const file = new File(uri);
  if (!file.exists) throw new TypeError('Upload file does not exist or is inaccessible.');
  return {
    kind: 'uri',
    uri,
    size: file.size,
    name: metadata.name ?? file.name,
    mediaType: metadata.mediaType ?? file.type,
  };
}

export async function pickNativeTaskMedia(kind: 'image' | 'video'): Promise<FileInput | null> {
  try {
    const result = await File.pickFileAsync(undefined, `${kind}/*`);
    const file = Array.isArray(result) ? result[0] : result;
    return file ? nativeFileInput(file.uri) : null;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_PICKER_CANCELLED') return null;
    throw error;
  }
}

/** Pair with expo/fetch: its multipart serializer supports Expo File/Blob bytes. */
export function createNativeMultipartPort(): MultipartPort {
  return {
    async build(parts, signal) {
      checkCancelled(signal);
      const body = new FormData();
      for (const part of parts) {
        checkCancelled(signal);
        if (part.kind === 'text') {
          body.append(part.name, part.value);
        } else if (part.kind === 'json') {
          const json = JSON.stringify(part.value);
          if (json === undefined) throw new TypeError('Multipart JSON part must be serializable.');
          body.append(
            part.name,
            Object.assign(
              new Blob([json], {
                type: 'application/json',
                lastModified: 0,
              }),
              { name: 'payload.json' },
            ),
          );
        } else {
          const input = part.file;
          const file = input.kind === 'uri' ? new File(input.uri) : input.blob;
          if (file instanceof File && !file.exists) {
            throw new TypeError('Upload file does not exist or is inaccessible.');
          }
          if (input.size !== file.size) throw new TypeError('Upload file size does not match its metadata.');
          // Expo fetch reads File bytes directly. File.slice constructs a global RN
          // Blob from a typed array, which React Native does not support.
          const upload = input.kind === 'uri' ? file : file.slice(0, input.size, input.mediaType);
          Object.defineProperties(upload, {
            name: { value: input.name, configurable: true },
            type: { value: input.mediaType, configurable: true },
          });
          body.append(part.name, upload);
        }
      }
      checkCancelled(signal);
      return body;
    },
  };
}

/** Android system pickers keep support documents within user-selected storage. */
export async function pickNativeSupportFile(kind: 'image' | 'pdf'): Promise<FileInput | null> {
  try {
    const result = await File.pickFileAsync(undefined, kind === 'pdf' ? 'application/pdf' : 'image/*');
    const file = Array.isArray(result) ? result[0] : result;
    return file ? nativeFileInput(file.uri) : null;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_PICKER_CANCELLED') return null;
    throw error;
  }
}
export async function saveNativeSupportFile(blob: Blob, name: string, current: () => boolean): Promise<void> {
  const directory = await Directory.pickDirectoryAsync();
  if (!current()) throw new Error('Session changed');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!current()) throw new Error('Session changed');
  const file = directory.createFile(name.replace(/[^a-zA-Z0-9._-]/g, '_'), blob.type || 'application/pdf');
  file.write(bytes);
}
