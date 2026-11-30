import { requireOptionalNativeModule } from 'expo';

interface IOSServices {
  addListener(event: 'onFcmToken', listener: (event: { token: string }) => void): { remove(): void };
  getFcmToken(apnsToken: string): Promise<string>;
}

export function iosFcm() {
  const module = requireOptionalNativeModule<IOSServices>('StayFlowIOSServices');
  if (!module) throw new Error('iOS push services are unavailable; rebuild the iOS app');
  return module;
}
