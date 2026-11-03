/** Root-relative website routes/assets; router-owned routes use BrowserRouter's basename. */
export function websitePath(path: string, base = '/landing-page/'): string {
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}
