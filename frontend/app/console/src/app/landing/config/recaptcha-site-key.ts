/** reCAPTCHA v2 checkbox site key for the trial form. Public by design; the secret stays in the backend env. */
export function recaptchaSiteKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key) throw new Error('RECAPTCHA_SITE_KEY is required.');
  if (!/^[\w-]{20,100}$/.test(key)) throw new Error('RECAPTCHA_SITE_KEY is not a reCAPTCHA site key.');
  return key;
}
