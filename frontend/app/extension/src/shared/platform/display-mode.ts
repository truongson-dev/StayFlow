import { browser } from 'wxt/browser';

const parameters = () => new URLSearchParams(window.location.search);
const sourceWindowId = () => {
  const value = parameters().get('sourceWindowId');
  const id = value === null ? NaN : Number(value);
  return Number.isInteger(id) && id >= 0 ? id : null;
};
export const getDisplayMode = () =>
  parameters().get('display') === 'float' ? ('float' as const) : ('sidebar' as const);
export const getDisplayWindow = () => window;
export const supportsFloatingDisplay = () =>
  typeof browser.windows?.create === 'function' && typeof browser.sidePanel?.close === 'function';
// Each surface owns its runtime; its mode remains fixed for that document's lifetime.
export const subscribeDisplayMode = () => () => {};

/** Called by app bootstrap only after the new surface has restored its saved session. */
export async function completeDisplayTransition() {
  const id = sourceWindowId();
  if (getDisplayMode() === 'float' && id !== null) await browser.sidePanel.close({ windowId: id });
}

export async function setDisplayMode(mode: 'sidebar' | 'float') {
  if (mode === getDisplayMode()) return;
  if (mode === 'sidebar') {
    const id = sourceWindowId();
    if (id === null) throw new Error('Không tìm thấy cửa sổ để mở thanh bên.');
    // Keep this first: Chrome requires the user's click for sidePanel.open.
    await browser.sidePanel.open({ windowId: id });
    await browser.windows.update(id, { focused: true });
    window.close();
    return;
  }
  if (!supportsFloatingDisplay()) throw new Error('Trình duyệt chưa hỗ trợ cửa sổ nổi.');
  const current = await browser.windows.getCurrent();
  if (current.id === undefined) throw new Error('Không tìm thấy cửa sổ để mở thanh bên.');
  const url = new URL(browser.runtime.getURL('/sidepanel.html'));
  url.searchParams.set('display', 'float');
  url.searchParams.set('sourceWindowId', String(current.id));
  const existing = (await browser.windows.getAll({ populate: true })).find(
    (candidate) => candidate.type === 'popup' && candidate.tabs?.some((tab) => tab.url === url.href),
  );
  if (existing?.id !== undefined) {
    await browser.windows.update(existing.id, { focused: true });
    await browser.sidePanel.close({ windowId: current.id });
    return;
  }
  // A packaged extension page owns its JS, CSS and session independently of the sidebar.
  await browser.windows.create({ url: url.href, type: 'popup', width: 420, height: 848, focused: true });
}
