import type { Locale } from '@repo/shared/i18n';

export interface PrintContent {
  template: 'welcome' | 'bill';
  expiry: boolean;
  instructions: boolean;
  /** Vietnamese source copy, translated into the print language when rendered. */
  greeting: string;
  message: string;
  /** `both` prints Vietnamese followed by English. */
  language: Locale | 'both';
}
