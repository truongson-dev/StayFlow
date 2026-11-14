/**
 * Manifest version of a build. Staging release builds pass the CI run (tooling/ci/release/artifacts.py
 * `STAYFLOW_EXTENSION_BUILD`) so every rc zip has its own increasing `X.Y.Z.<run>`, which the update notice compares;
 * Chrome shows `version_name` X.Y.Z. Production and local builds keep package.json's `X.Y.Z`.
 */
export function releaseManifestVersion(
  packageVersion: string,
  releaseBuild: string | undefined,
): { version: string; version_name?: string } {
  if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(packageVersion)) throw new Error('Extension version must be X.Y.Z');
  if (!releaseBuild) return { version: packageVersion };
  if (!/^[1-9]\d{0,4}$/.test(releaseBuild) || Number(releaseBuild) > 65535) {
    throw new Error('STAYFLOW_EXTENSION_BUILD must be the CI run number, 1 to 65535');
  }
  return { version: `${packageVersion}.${releaseBuild}`, version_name: packageVersion };
}
