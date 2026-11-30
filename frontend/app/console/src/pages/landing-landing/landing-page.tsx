import { PlainButton } from '@/shared/landing-ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './landing.module.css';
import motion from './landing-motion.module.css';
import { useEffect, useState } from 'react';
import Hero from '@/widgets/landing-hero';
import { Ecosystem, Problems } from '@/widgets/landing-editorial-sections';
import Audience, { DownloadBand } from '@/widgets/landing-audience';
import Dashboard from '@/widgets/landing-dashboard';
import VideoDemo from '@/widgets/landing-video-demo';
import PricingSection from '@/widgets/landing-pricing';
import Faq from '@/widgets/landing-faq';
import ContactForm from '@/widgets/landing-contact';
import CtaBand from '@/widgets/landing-cta-band';
import ProductTour from '@/widgets/landing-product-tour';
import Scenarios from '@/widgets/landing-scenarios';
import { useReveal, documentFontsReady } from '@/shared/landing-platform';
import { useI18n } from '@/shared/landing-i18n';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** `captchaSiteKey` is resolved from the runtime env by the app layer and used by the contact form. */
export default function LandingPage({ captchaSiteKey }: { captchaSiteKey: string }) {
  const { lang } = useI18n();
  // Re-run reveal observer whenever language changes (content remounts).
  useReveal();
  useScrollToHash();

  return (
    <div key={lang} className={motion.root}>
      <main>
        <Hero />
        <Problems />
        <Ecosystem />
        <ProductTour />
        <Dashboard />
        <VideoDemo />
        <Audience />
        <Scenarios />
        <DownloadBand />
        <PricingSection />
        <CtaBand />
        <Faq />
        <ContactForm captchaSiteKey={captchaSiteKey} />
      </main>
      <BackToTop />
    </div>
  );
}

// Navigating in from another route (e.g. Navbar on /dung-thu linking to
// "/#bang-gia") lands here as a fresh page load. The browser tries to jump
// to the hash before React has rendered the target section, so it silently
// fails. Retry once the section exists in the DOM.
function useScrollToHash() {
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    const id = hash.slice(1);
    let cancelled = false;
    // Fonts and eager product images can change section offsets after React mounts.
    const images = Array.from(document.images).filter((image) => image.loading !== 'lazy');
    void Promise.allSettled([documentFontsReady(), ...images.map((image) => image.decode())]).then(() => {
      if (!cancelled) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => {
      cancelled = true;
    };
  }, []);
}

function BackToTop() {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 600);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <PlainButton
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={marketingClasses(
        `fixed bottom-23 right-7 z-40 grid h-11 w-11 place-items-center rounded-full bg-brand text-inverse shadow-strong transition-all hover:bg-brand-hover ${
          show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`,
      )}
      aria-label={t.common.backToTop}
    >
      <svg
        viewBox="0 0 24 24"
        className={marketingClasses('h-5 w-5')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M12 19V5M6 11l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </PlainButton>
  );
}
