import type { BrowserContext, Page } from 'playwright';
import type { BrowserLanding, BrowserObservation, BrowserRefAction } from '../../../packages/shared/platform/index';

export const deadlines: { launch: number; navigation: number; bridge: number; settle: number; dom: number };
export function within<T>(ms: number, label: string, operation: Promise<T>): Promise<T>;
export type PmsBrowser = {
  page: Page;
  context: BrowserContext;
  tabId(): Promise<number>;
  observe(allowedOrigin: string): Promise<BrowserObservation>;
  settle(allowedOrigin: string): Promise<{ settled: boolean; settleMs: number }>;
  execute(action: BrowserRefAction, observation: BrowserObservation): Promise<void>;
  /** Scrolls each same-origin frame of the PMS tab to its end; `NAVIGATION_TAB_HIDDEN` when the tab is not shown. */
  scroll(allowedOrigin: string): Promise<void>;
  /** Opens `url` of `allowedOrigin` in the PMS tab; where the tab landed (`signIn`: the PMS's sign-in address, when known). */
  open(allowedOrigin: string, url: string, signIn?: string): Promise<BrowserLanding>;
  dom(): Promise<Array<{ url: string; elements: unknown[] }>>;
  close(): Promise<void>;
};
export function launchPmsBrowser(options?: {
  headless?: boolean;
  viewport?: { width: number; height: number };
}): Promise<PmsBrowser>;
