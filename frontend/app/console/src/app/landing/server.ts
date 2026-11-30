import type { GetServerSideProps } from 'next';
import { recaptchaSiteKey } from './config';
export const getServerSideProps: GetServerSideProps<{ captchaSiteKey: string }> = async ({ res, params }) => {
  res.setHeader('Cache-Control', 'no-store');
  const segments = params?.path;
  const path = Array.isArray(segments) ? segments.join('/') : (segments ?? '');
  // Static misses must never fall through to the SPA, even without the edge proxy.
  if (/\.[^/]+$/.test(path) || /^(?:assets|download|brochure\/downloads)\//.test(path)) {
    res.statusCode = 404;
    res.removeHeader('Content-Disposition');
    res.end();
    return { props: { captchaSiteKey: '' } };
  }
  return { props: { captchaSiteKey: recaptchaSiteKey(process.env.RECAPTCHA_SITE_KEY) } };
};
