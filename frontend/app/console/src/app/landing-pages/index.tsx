import type { AppProps } from 'next/app';
import '../landing/boot.css';
import '@/shared/landing-global';
export default function LandingPagesApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
