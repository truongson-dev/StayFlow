/**
 * A newer build than the installed one. Mobile and the extension learn it from the backend's published update policy
 * for their platform (written by the release pipeline); the Console from its own client-release endpoint.
 */
export interface AppUpdateNotice {
  /** Stable for one release: dismissing the banner hides it for this id only. */
  id: string;
  version?: string;
  build?: string;
  notes?: string;
  /** Where this environment installs the build from, as named by the backend (store, TestFlight, zip download). */
  url?: string;
  /**
   * `store` opens {@link url}; `download`/`downloading`/`restart` are Google Play's in-app flexible update; `fetch` asks
   * the browser's store to deliver the build (Chrome Web Store install); `guide` walks the receptionist through
   * replacing an unpacked extension; `reload` loads a build that is already on the device.
   */
  action: 'reload' | 'download' | 'downloading' | 'restart' | 'store' | 'fetch' | 'guide';
}
/** The running build, shown as "Bản đang dùng 0.1.12 (bản dựng 1905)". */
export interface InstalledApp {
  version: string;
  build?: string;
}
