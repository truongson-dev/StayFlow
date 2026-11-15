import { CameraView, useCameraPermissions } from 'expo-camera';
import type { ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

export const useQrCameraPermission = useCameraPermissions;
export const openCameraSettings = () => Linking.openSettings();
/** Native camera stays at the platform boundary; only decoded text reaches the check-in page. */
export function NativeQrCamera({
  active,
  onCode,
  children,
}: {
  active: boolean;
  onCode: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {/* Expo CameraView cannot contain children; only the camera background is absolutely positioned. */}
      <CameraView
        style={StyleSheet.absoluteFillObject}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={
          active
            ? (result) => {
                const text = decodedQrText(result.data);
                if (text !== null) onCode(text);
              }
            : undefined
        }
      />
      {children}
    </View>
  );
}

/**
 * The Android scanner also reports barcode candidates it has not decoded yet (used for auto zoom). Their text is
 * blank, so they are not scans and must not reach the page as an unreadable code.
 */
export function decodedQrText(data: string | null | undefined): string | null {
  return data?.trim() ? data : null;
}
