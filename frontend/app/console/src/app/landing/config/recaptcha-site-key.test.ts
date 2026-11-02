import { describe, expect, it } from 'vitest';
import { recaptchaSiteKey } from './recaptcha-site-key';

describe('trial form reCAPTCHA site key', () => {
  it('is required in every mode', () => {
    expect(() => recaptchaSiteKey(undefined)).toThrow('RECAPTCHA_SITE_KEY');
    expect(() => recaptchaSiteKey(' ')).toThrow('RECAPTCHA_SITE_KEY');
  });
  it('keeps a configured key and rejects values that cannot be one', () => {
    expect(recaptchaSiteKey(' 6LeSNnksAAAAAExampleSiteKey_-12 ')).toBe('6LeSNnksAAAAAExampleSiteKey_-12');
    expect(() => recaptchaSiteKey('<script>')).toThrow();
  });
});
