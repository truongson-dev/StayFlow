import { browser } from 'wxt/browser';
/** The release version people read (`0.1.12`); a staging build keeps its CI run only in the manifest version. */
export function getAppVersion() {
  const manifest = browser.runtime.getManifest();
  return manifest.version_name ?? manifest.version;
}
