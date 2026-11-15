import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { StoragePort } from '@repo/shared/platform';
import { rememberedEmailStorageKey } from '../preferences/login-email';
import { createSecureStorage } from './index';

const installationMarkerName = '.stayflow-installation-v1';

interface InstallationMarker {
  readonly exists: boolean;
  create(options: { overwrite: boolean }): void;
  write(content: string): void;
  delete(): void;
}

/**
 * iOS Keychain survives uninstall. The sandbox marker does not, so a missing marker means that credentials from an
 * earlier installation must be removed before any session restore or remembered-email read can start.
 */
export async function prepareMobileInstallation(
  sessionKey: string,
  dependencies: {
    os?: typeof Platform.OS;
    storage?: StoragePort;
    marker?: InstallationMarker;
  } = {},
): Promise<void> {
  const os = dependencies.os ?? Platform.OS;
  if (os !== 'ios') return;

  const marker = dependencies.marker ?? new File(Paths.document, installationMarkerName);
  if (marker.exists) return;

  const storage = dependencies.storage ?? createSecureStorage();
  await storage.remove(sessionKey);
  await storage.remove(rememberedEmailStorageKey);

  try {
    marker.create({ overwrite: true });
    marker.write('1');
  } catch (error) {
    // A created but unwritten marker must not let the next launch restore credentials that cleanup did not finish.
    if (marker.exists) marker.delete();
    throw error;
  }
}
