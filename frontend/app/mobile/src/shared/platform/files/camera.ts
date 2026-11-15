import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { PermissionsAndroid, Platform } from 'react-native';
import type { FileInput, MediaPickerSource } from '@repo/shared/platform';
import type { Message } from '@repo/shared/i18n';
import { nativeFileInput } from './index';

// `detail` is Vietnamese source copy the app translates; the Error message stays for logs.
const permissionError = (detail: Message) => Object.assign(new Error(detail.key), { detail });

// Only exact picker results inside this app's picker cache can be released.
// A URI supplied by a caller is not proof of ownership.
const pickerCopies = new WeakMap<FileInput, string>();
function pickerCacheUri(uri: string): string | undefined {
  const cache = `${Paths.cache.uri.replace(/\/$/, '')}/`;
  if (!uri.startsWith(cache)) return;
  const relative = uri.slice(cache.length);
  // Expo's iOS MediaHandler can use the cache root; its FileSystemLegacyUtilities
  // names those copies UUID + extension. Android uses the ImagePicker directory.
  if (Platform.OS === 'ios' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\.[a-z\d]+$/i.test(relative)) return uri;
  if (!relative.startsWith('ImagePicker/')) return;
  const name = relative.slice('ImagePicker/'.length);
  if (!name || name === '.' || name === '..' || /[/\\%?#]/.test(name)) return;
  return uri;
}
function releasePickerCopy(uri: string): boolean {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
    return true;
  } catch {
    // Cache cleanup must never turn an acknowledged message into a send failure; the system clears its cache later.
    return false;
  }
}
export function releaseNativeMediaFiles(files: readonly FileInput[]): void {
  for (const input of files) {
    const uri = pickerCopies.get(input);
    if (uri && releasePickerCopy(uri)) pickerCopies.delete(input);
  }
}

/** Camera/gallery SDK and native permissions stay at the platform boundary. */
export async function pickNativeMediaFiles(source: MediaPickerSource, selectionLimit: number): Promise<FileInput[]> {
  if (!Number.isSafeInteger(selectionLimit) || selectionLimit < 1) return [];
  if (source !== 'library') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted)
      throw permissionError({ key: 'Chưa được phép dùng camera. Hãy bật quyền Camera trong cài đặt ứng dụng.' });
    if (source === 'camera-video' && Platform.OS === 'android') {
      const microphone = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      if (microphone !== PermissionsAndroid.RESULTS.GRANTED)
        throw permissionError({ key: 'Cần quyền Micro để quay video có âm thanh.' });
    }
  }
  const result =
    source === 'library'
      ? await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images', 'videos'],
          allowsMultipleSelection: selectionLimit > 1,
          selectionLimit,
          quality: 0.85,
        })
      : await ImagePicker.launchCameraAsync({
          mediaTypes: source === 'camera-video' ? ['videos'] : ['images'],
          quality: 0.85,
          videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
        });
  if (result.canceled) return [];
  const files: FileInput[] = [];
  try {
    for (const asset of result.assets) {
      const file = nativeFileInput(asset.uri, {
        ...(asset.fileName ? { name: asset.fileName } : {}),
        ...(asset.mimeType ? { mediaType: asset.mimeType } : {}),
      });
      const uri = pickerCacheUri(asset.uri);
      if (uri) pickerCopies.set(file, uri);
      files.push(file);
    }
    return files;
  } catch (error) {
    // Metadata can fail partway through the result. None of these SDK-created
    // copies will reach the caller, including assets not yet mapped.
    for (const asset of result.assets) {
      const uri = pickerCacheUri(asset.uri);
      if (uri) releasePickerCopy(uri);
    }
    throw error;
  }
}

/** Evidence capture keeps its existing single-file contract. */
export async function pickNativeMedia(source: MediaPickerSource): Promise<FileInput | null> {
  return (await pickNativeMediaFiles(source, 1))[0] ?? null;
}
