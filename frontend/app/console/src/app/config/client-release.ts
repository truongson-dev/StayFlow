export const clientBuild = process.env.NEXT_PUBLIC_CLIENT_BUILD ?? 'development';
export const clientBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
export function clientReleaseResponse() {
  return Response.json({ build: clientBuild }, { headers: { 'Cache-Control': 'no-store' } });
}
/** A browser pathname as the Console router reads it (`usePathname`): without the base path. */
export function routerPathname(pathname: string, basePath = clientBasePath): string {
  if (!basePath || (pathname !== basePath && !pathname.startsWith(`${basePath}/`))) return pathname;
  return pathname.slice(basePath.length) || '/';
}
