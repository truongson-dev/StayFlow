import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: { document: {} } }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

import { rememberedEmailStorageKey } from '../preferences/login-email';
import { prepareMobileInstallation } from './installation';

function setup(exists = false) {
  let markerExists = exists;
  const marker = {
    get exists() {
      return markerExists;
    },
    create: vi.fn(() => {
      markerExists = true;
    }),
    write: vi.fn(),
    delete: vi.fn(() => {
      markerExists = false;
    }),
  };
  const storage = {
    get: vi.fn<(key: string) => Promise<string | null>>(async () => null),
    set: vi.fn<(key: string, value: string) => Promise<void>>(async () => undefined),
    remove: vi.fn<(key: string) => Promise<void>>(async () => undefined),
  };
  return { marker, storage };
}

describe('mobile installation lifecycle', () => {
  it('leaves Android storage unchanged because uninstall already clears it', async () => {
    const { marker, storage } = setup();
    await prepareMobileInstallation('session', { os: 'android', marker, storage });
    expect(storage.remove).not.toHaveBeenCalled();
    expect(marker.create).not.toHaveBeenCalled();
  });

  it('keeps credentials on an existing iOS installation', async () => {
    const { marker, storage } = setup(true);
    await prepareMobileInstallation('session', { os: 'ios', marker, storage });
    expect(storage.remove).not.toHaveBeenCalled();
    expect(marker.create).not.toHaveBeenCalled();
  });

  it('clears the session and remembered email before marking a fresh iOS installation ready', async () => {
    const { marker, storage } = setup();
    await prepareMobileInstallation('session', { os: 'ios', marker, storage });
    expect(storage.remove.mock.calls.map(([key]) => key)).toEqual(['session', rememberedEmailStorageKey]);
    expect(marker.create).toHaveBeenCalledWith({ overwrite: true });
    expect(marker.write).toHaveBeenCalledWith('1');
  });

  it('does not mark the installation ready when credential cleanup fails', async () => {
    const { marker, storage } = setup();
    storage.remove.mockRejectedValueOnce(new Error('keychain unavailable'));
    await expect(prepareMobileInstallation('session', { os: 'ios', marker, storage })).rejects.toThrow(
      'keychain unavailable',
    );
    expect(marker.create).not.toHaveBeenCalled();
  });

  it('removes a partial marker when writing it fails', async () => {
    const { marker, storage } = setup();
    marker.write.mockImplementationOnce(() => {
      throw new Error('filesystem unavailable');
    });
    await expect(prepareMobileInstallation('session', { os: 'ios', marker, storage })).rejects.toThrow(
      'filesystem unavailable',
    );
    expect(marker.delete).toHaveBeenCalledOnce();
  });
});
