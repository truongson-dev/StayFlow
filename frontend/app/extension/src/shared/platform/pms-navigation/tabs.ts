import { browser } from 'wxt/browser';

/** The receptionist's current tab: the active tab of the last-focused window, else of the current window. */
export async function queryActiveTab(): Promise<{ id?: number; title?: string; url?: string } | undefined> {
  const queries: Parameters<typeof browser.tabs.query>[0][] = [
    { active: true, lastFocusedWindow: true },
    { active: true, currentWindow: true },
  ];
  for (const query of queries) {
    const tabs = await browser.tabs.query(query).catch(() => []);
    if (tabs[0]) return tabs[0];
  }
  return undefined;
}

/** Brings the exact source tab and its containing window to the front. */
export async function focusBrowserTab(tabId: number): Promise<void> {
  const target = await browser.tabs.get(tabId);
  await browser.tabs.update(tabId, { active: true });
  await browser.windows.update(target.windowId, { focused: true });
}
