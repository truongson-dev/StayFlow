import type { InstalledApp } from '@repo/entities/app-update';

/** A staging build carries the CI run as a fourth manifest part (`0.1.12.3294`); a production build has none. */
export function extensionReleaseBuild(installed: InstalledApp | null): string | undefined {
  if (!installed?.build || installed.build === installed.version) return undefined;
  return installed.build.split('.').slice(3).join('.') || undefined;
}
