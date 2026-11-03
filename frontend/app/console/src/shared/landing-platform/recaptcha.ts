/** The part of Google's `grecaptcha` global the trial form uses (v2 checkbox, explicit rendering). */
export interface RecaptchaApi {
  render(container: HTMLElement, parameters: RecaptchaParameters): number;
  reset(widget?: number): void;
}

export interface RecaptchaParameters {
  sitekey: string;
  theme?: 'light' | 'dark';
  size?: RecaptchaSize;
  hl?: string;
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

export type RecaptchaSize = 'normal' | 'compact';

/** Google's fixed checkbox frames: `compact` is the narrow variant for phones. */
export const recaptchaFrames: Readonly<Record<RecaptchaSize, { width: number; height: number }>> = {
  normal: { width: 304, height: 78 },
  compact: { width: 164, height: 144 },
};

/** The normal checkbox when it fits the available width, otherwise the compact one; a frame cannot resize. */
export const recaptchaSize = (availableWidth: number): RecaptchaSize =>
  availableWidth >= recaptchaFrames.normal.width ? 'normal' : 'compact';

export const RECAPTCHA_SCRIPT = 'https://www.google.com/recaptcha/api.js';
const READY = '__stayflowRecaptchaReady';

type RecaptchaWindow = Window & { grecaptcha?: RecaptchaApi; [READY]?: () => void };

let loading: Promise<RecaptchaApi> | null = null;

/**
 * Loads Google's script once, on the first form that needs it, and resolves with the API when it is ready.
 * A failed load is forgotten so the next mount tries again. `lang` only applies to the first load.
 */
export function loadRecaptcha(lang: string): Promise<RecaptchaApi> {
  if (loading) return loading;
  const attempt = new Promise<RecaptchaApi>((resolve, reject) => {
    const target = window as RecaptchaWindow;
    target[READY] = () =>
      target.grecaptcha ? resolve(target.grecaptcha) : reject(new Error('reCAPTCHA did not initialise'));
    const script = document.createElement('script');
    script.src = `${RECAPTCHA_SCRIPT}?render=explicit&onload=${READY}&hl=${encodeURIComponent(lang)}`;
    script.async = true;
    script.onerror = () => {
      script.remove();
      reject(new Error('reCAPTCHA could not be loaded'));
    };
    document.head.appendChild(script);
  });
  loading = attempt;
  attempt.catch(() => {
    if (loading === attempt) loading = null;
  });
  return attempt;
}
