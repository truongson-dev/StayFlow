import { expect, it, vi } from 'vitest';
vi.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: vi.fn() }));
vi.mock('react-native', () => ({
  Linking: { openSettings: vi.fn() },
  StyleSheet: { absoluteFillObject: {} },
  View: () => null,
}));
import { decodedQrText } from './qr-camera';
it('ignores undecoded barcode candidates and forwards decoded text unchanged', () => {
  expect(decodedQrText(undefined)).toBeNull();
  expect(decodedQrText(null)).toBeNull();
  expect(decodedQrText('')).toBeNull();
  expect(decodedQrText(' \n')).toBeNull();
  expect(decodedQrText('8LQKWO')).toBe('8LQKWO');
  expect(decodedQrText(' {"code":"8LQKWO"} ')).toBe(' {"code":"8LQKWO"} ');
});
