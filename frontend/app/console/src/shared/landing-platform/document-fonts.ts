/** boot.js loads the font stylesheet asynchronously, before the page mounts. */
export async function documentFontsReady(): Promise<void> {
  const stylesheet = document.querySelector<HTMLLinkElement>('link[href^="https://fonts.googleapis.com/"]');
  if (stylesheet && !stylesheet.sheet) {
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        stylesheet.removeEventListener('load', finish);
        stylesheet.removeEventListener('error', finish);
        resolve();
      };
      // An unavailable font must not prevent an anchor from using fallback layout.
      const timeout = setTimeout(finish, 10_000);
      stylesheet.addEventListener('load', finish, { once: true });
      stylesheet.addEventListener('error', finish, { once: true });
    });
  }
  const page = document.querySelector('.website-shell');
  if (!page) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      document.fonts.load(getComputedStyle(page).font).then(() => document.fonts.ready),
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, 10_000);
      }),
    ]);
  } catch {
    // Failed font requests leave the existing system-font layout usable.
  } finally {
    clearTimeout(timeout);
  }
}
