/** Local executable override is explicit; CI resolves the pinned image's bundled browser. */
export function browserOptions() {
  return {
    headless: true,
    ...(process.env.FE_BROWSER_EXECUTABLE ? { executablePath: process.env.FE_BROWSER_EXECUTABLE } : {}),
  };
}
