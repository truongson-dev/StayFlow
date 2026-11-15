import { browser } from 'wxt/browser';

export async function openConsolePage(url: string): Promise<void> {
  await browser.tabs.create({ url });
}
