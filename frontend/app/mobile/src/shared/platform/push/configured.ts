import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** A configured native build expects push registration; the UI can explain failures per platform. */
export function isPushConfigured(): boolean {
  return Boolean(
    Platform.OS === 'ios'
      ? Constants.expoConfig?.ios?.googleServicesFile
      : Constants.expoConfig?.android?.googleServicesFile,
  );
}
