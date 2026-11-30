import { beforeEach, expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({
  permission: vi.fn(),
  camera: vi.fn(),
  library: vi.fn(),
  microphone: vi.fn(),
  file: vi.fn(),
  deleted: vi.fn(),
  platform: { OS: 'android' },
}));
vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: sdk.permission,
  launchCameraAsync: sdk.camera,
  launchImageLibraryAsync: sdk.library,
  UIImagePickerControllerQualityType: { Medium: 1 },
}));
vi.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///app/cache/' } },
  File: class {
    exists = true;
    constructor(private uri: string) {}
    delete() {
      sdk.deleted(this.uri);
    }
  },
}));
vi.mock('react-native', () => ({
  Platform: sdk.platform,
  PermissionsAndroid: {
    request: sdk.microphone,
    PERMISSIONS: { RECORD_AUDIO: 'microphone' },
    RESULTS: { GRANTED: 'granted' },
  },
}));
vi.mock('./index', () => ({ nativeFileInput: sdk.file }));
import { pickNativeMedia, pickNativeMediaFiles, releaseNativeMediaFiles } from './camera';
beforeEach(() => {
  vi.clearAllMocks();
  sdk.platform.OS = 'android';
  sdk.permission.mockResolvedValue({ granted: true });
  sdk.microphone.mockResolvedValue('granted');
  sdk.camera.mockResolvedValue({ canceled: true });
  sdk.library.mockResolvedValue({ canceled: true });
});
it('does not open camera after denied permission', async () => {
  sdk.permission.mockResolvedValue({ granted: false });
  await expect(pickNativeMedia('camera-photo')).rejects.toThrow('Camera');
  expect(sdk.camera).not.toHaveBeenCalled();
});
it('opens photo capture without asking microphone and cancellation yields no file', async () => {
  expect(await pickNativeMedia('camera-photo')).toBeNull();
  expect(sdk.microphone).not.toHaveBeenCalled();
  expect(sdk.camera).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images'] }));
});
it('requires microphone for video and maps the real captured URI and metadata', async () => {
  sdk.camera.mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///clip.mp4', fileName: 'clip.mp4', mimeType: 'video/mp4' }],
  });
  sdk.file.mockReturnValue({
    kind: 'uri',
    uri: 'file:///clip.mp4',
    mediaType: 'video/mp4',
    name: 'clip.mp4',
    size: 1024,
  });
  expect(await pickNativeMedia('camera-video')).toMatchObject({ mediaType: 'video/mp4' });
  expect(sdk.microphone).toHaveBeenCalledWith('microphone');
  expect(sdk.camera).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['videos'] }));
  expect(sdk.file).toHaveBeenCalledWith('file:///clip.mp4', { name: 'clip.mp4', mediaType: 'video/mp4' });
});
it('denied microphone prevents video capture', async () => {
  sdk.microphone.mockResolvedValue('denied');
  await expect(pickNativeMedia('camera-video')).rejects.toThrow('Micro');
  expect(sdk.camera).not.toHaveBeenCalled();
});
it('uses library selection without requesting camera or microphone', async () => {
  expect(await pickNativeMedia('library')).toBeNull();
  expect(sdk.permission).not.toHaveBeenCalled();
  expect(sdk.microphone).not.toHaveBeenCalled();
  expect(sdk.library).toHaveBeenCalledWith(
    expect.objectContaining({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: false }),
  );
});

it('returns every library asset and passes remaining capacity to the native picker', async () => {
  const assets = ['a.jpg', 'b.mp4', 'c.png'].map((name) => ({
    uri: `file:///${name}`,
    fileName: name,
    mimeType: name.endsWith('mp4') ? 'video/mp4' : 'image/png',
  }));
  sdk.library.mockResolvedValue({ canceled: false, assets });
  sdk.file.mockImplementation((uri, metadata) => ({ kind: 'uri', uri, ...metadata, size: 1 }));
  const files = await pickNativeMediaFiles('library', 3);
  expect(files.map((file) => file.name)).toEqual(['a.jpg', 'b.mp4', 'c.png']);
  expect(sdk.library).toHaveBeenCalledWith(
    expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 3 }),
  );
});
it('does not open a picker at capacity and returns no files on cancellation', async () => {
  expect(await pickNativeMediaFiles('library', 0)).toEqual([]);
  expect(sdk.library).not.toHaveBeenCalled();
  expect(await pickNativeMediaFiles('library', 2)).toEqual([]);
});
it('does not silently truncate if a native picker returns more than requested', async () => {
  sdk.library.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///1.jpg' }, { uri: 'file:///2.jpg' }] });
  sdk.file.mockImplementation((uri) => ({ kind: 'uri', uri, name: uri, mediaType: 'image/jpeg', size: 1 }));
  expect(await pickNativeMediaFiles('library', 1)).toHaveLength(2);
});

it('releases only exact picker results in its own cache, once, without trusting caller URIs', async () => {
  const uris = [
    'file:///app/cache/ImagePicker/owned.jpg',
    'content://media/photo/1',
    'file:///storage/DCIM/original.jpg',
    'file:///app/documents/original.jpg',
    'file:///app/cache/unrelated.jpg',
    'file:///app/cache/ImagePicker/../unrelated.jpg',
    'file:///app/cache/ImagePicker/%2e%2e%2foriginal.jpg',
    'file:///other/cache/ImagePicker/photo.jpg',
    'file:///app/cache/ImagePicker-other/photo.jpg',
  ];
  sdk.library.mockResolvedValue({ canceled: false, assets: uris.map((uri) => ({ uri })) });
  sdk.file.mockImplementation((uri) => ({ kind: 'uri', uri, name: 'photo.jpg', mediaType: 'image/jpeg', size: 1 }));
  const files = await pickNativeMediaFiles('library', 10);
  releaseNativeMediaFiles([{ ...files[0]! }]);
  expect(sdk.deleted).not.toHaveBeenCalled();
  releaseNativeMediaFiles(files);
  releaseNativeMediaFiles(files);
  expect(sdk.deleted.mock.calls).toEqual([['file:///app/cache/ImagePicker/owned.jpg']]);
});
it('keeps deletion failures out of the send result and permits another cleanup attempt', async () => {
  sdk.library.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///app/cache/ImagePicker/retry.jpg' }] });
  sdk.file.mockImplementation((uri) => ({ kind: 'uri', uri, name: 'retry.jpg', mediaType: 'image/jpeg', size: 1 }));
  const files = await pickNativeMediaFiles('library', 1);
  sdk.deleted.mockImplementationOnce(() => {
    throw new Error('IO failure');
  });
  expect(() => releaseNativeMediaFiles(files)).not.toThrow();
  releaseNativeMediaFiles(files);
  expect(sdk.deleted).toHaveBeenCalledTimes(2);
});

it('cleans all picker cache results if reading metadata fails partway through selection', async () => {
  sdk.library.mockResolvedValue({
    canceled: false,
    assets: ['a', 'b', 'c'].map((name) => ({ uri: `file:///app/cache/ImagePicker/${name}.jpg` })),
  });
  sdk.file.mockImplementation((uri) => {
    if (uri.endsWith('/b.jpg')) throw new Error('Metadata unavailable');
    return { kind: 'uri', uri, name: 'photo.jpg', mediaType: 'image/jpeg', size: 1 };
  });
  await expect(pickNativeMediaFiles('library', 3)).rejects.toThrow('Metadata unavailable');
  expect(sdk.deleted.mock.calls).toEqual(['a', 'b', 'c'].map((name) => [`file:///app/cache/ImagePicker/${name}.jpg`]));
});

it('releases iOS SDK UUID copies in the cache root but not arbitrary cache files', async () => {
  sdk.platform.OS = 'ios';
  const uri = 'file:///app/cache/A1234567-1234-4567-ABCD-0123456789AB.jpg';
  sdk.library.mockResolvedValue({ canceled: false, assets: [{ uri }, { uri: 'file:///app/cache/unrelated.jpg' }] });
  sdk.file.mockImplementation((uri) => ({ kind: 'uri', uri, name: 'photo.jpg', mediaType: 'image/jpeg', size: 1 }));
  const files = await pickNativeMediaFiles('library', 2);
  releaseNativeMediaFiles([{ ...files[0]! }]);
  expect(sdk.deleted).not.toHaveBeenCalled();
  releaseNativeMediaFiles(files);
  expect(sdk.deleted.mock.calls).toEqual([[uri]]);
});
