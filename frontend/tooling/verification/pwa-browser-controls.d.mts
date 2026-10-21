import type { Locator, Page } from 'playwright';
export function assertPwaFitsViewport(page: Page): Promise<void>;

export function pwaLanguageTrigger(page: Page): Locator;
export function selectPwaLanguage(page: Page, locale: 'vi' | 'en' | 'ko'): Promise<void>;
export function acceptPwaTerms(page: Page, options?: { stay?: boolean }): Promise<void>;
