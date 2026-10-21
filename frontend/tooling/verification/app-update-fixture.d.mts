export function appUpdateFixture(
  path: string,
  release?: { version: string; build: string; notes?: string; storeUrl?: string | null } | null,
): { policy: Record<string, unknown> | null } | undefined;
