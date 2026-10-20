import type { Page } from 'playwright';

export const KIOTVIET_ORIGIN: string;
export type KiotVietShop = {
  shop: string;
  user: string;
  password: string;
  login: string;
  management(path: string): string;
  reception: string;
};
export function kiotVietShop(): KiotVietShop;
export function signIn(page: Page, shop: KiotVietShop): Promise<void>;
export function openPage(page: Page, url: string): Promise<void>;
export function shows(page: Page, text: string): Promise<unknown>;
/** Person names the test shop shows (customers grid, activity lines); read-only. Never log the values. */
export function harvestNames(page: Page, shop: KiotVietShop): Promise<string[]>;
