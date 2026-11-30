import { useEffect, useRef, useState } from 'react';
import {
  loadRecaptcha,
  recaptchaFrames,
  recaptchaSize,
  type RecaptchaApi,
  type RecaptchaSize,
} from '@/shared/landing-platform';

/**
 * reCAPTCHA v2 checkbox for the trial forms. Reports each solved token, clears it when Google expires it,
 * and starts a fresh challenge whenever `round` changes (a token is accepted once). A form column too narrow for
 * the normal checkbox (phones) gets Google's compact one.
 */
export function TrialRequestCaptcha({
  siteKey,
  lang,
  theme,
  round,
  onToken,
  onUnavailable,
}: {
  siteKey: string;
  lang: string;
  theme: 'light' | 'dark';
  round: number;
  onToken: (token: string | null) => void;
  onUnavailable: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<RecaptchaSize>('normal');
  const widget = useRef<{ api: RecaptchaApi; id: number } | null>(null);
  const callbacks = useRef({ onToken, onUnavailable });
  callbacks.current = { onToken, onUnavailable };

  useEffect(() => {
    let cancelled = false;
    const host = container.current;
    loadRecaptcha(lang).then(
      (api) => {
        if (cancelled || !host) return;
        // Chosen once per render: Google cannot resize a rendered frame.
        const chosen = recaptchaSize(host.clientWidth);
        setSize(chosen);
        // Google refuses to render twice into one element, so each mount gets a fresh child.
        const target = document.createElement('div');
        host.replaceChildren(target);
        widget.current = {
          api,
          id: api.render(target, {
            sitekey: siteKey,
            theme,
            size: chosen,
            hl: lang,
            callback: (token) => callbacks.current.onToken(token),
            'expired-callback': () => callbacks.current.onToken(null),
            'error-callback': () => {
              callbacks.current.onToken(null);
              callbacks.current.onUnavailable();
            },
          }),
        };
      },
      () => {
        if (!cancelled) callbacks.current.onUnavailable();
      },
    );
    return () => {
      cancelled = true;
      widget.current = null;
      callbacks.current.onToken(null);
      host?.replaceChildren();
    };
  }, [siteKey, lang, theme]);

  useEffect(() => {
    if (round > 0 && widget.current) widget.current.api.reset(widget.current.id);
  }, [round]);

  return (
    <div
      ref={container}
      // Reserved so the submit button does not jump when the frame appears.
      style={{ minHeight: recaptchaFrames[size].height, maxWidth: '100%', overflow: 'hidden' }}
    />
  );
}
