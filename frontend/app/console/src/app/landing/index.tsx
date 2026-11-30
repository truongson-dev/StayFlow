import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider } from '@/shared/landing-i18n';
import { LOCALIZED_ROUTES, matchLocalizedPath, type LocalizedRoute } from '@/shared/landing-routing';
import { useSmoothScroll } from '@/shared/landing-platform';
import LandingPage from '@/pages/landing-landing';
import TrialPage from '@/pages/landing-trial';
import PrivacyPolicyPage from '@/pages/landing-privacy-policy';
import TermsOfUsePage from '@/pages/landing-terms-of-use';
import UserGuidePage from '@/pages/landing-user-guide';
import NotFoundPage from '@/pages/landing-not-found';
import Navbar from '@/widgets/landing-navigation';
import Footer from '@/widgets/landing-footer';
import ZaloFloat from '@/widgets/landing-zalo-float';
import { ThemeProvider } from './providers/theme-provider';
import { LocalizedRouteSync } from './providers/localized-route-sync';
import { DocumentTitleSync } from './providers/document-title-sync';
import { TrialRequestProvider } from './providers/trial-request-provider';
import { LandingApiProvider } from './providers/landing-api-provider';
import { landingScope } from '@/shared/landing-styles';

const BrochurePage = lazy(() => import('@/pages/landing-brochure'));
const consoleUrl = '/console';

function documentPage({ page, topic }: LocalizedRoute) {
  if (page === 'privacy') return <PrivacyPolicyPage />;
  if (page === 'terms') return <TermsOfUsePage />;
  return <UserGuidePage topic={topic} />;
}
function WebsiteRoutes({ captchaSiteKey }: { captchaSiteKey: string }) {
  const { pathname } = useLocation();
  const brochure = pathname === '/brochure';
  // Brochure lật trang bằng thao tác riêng nên giữ cuộn gốc của trình duyệt.
  useSmoothScroll(!brochure);
  return (
    <div className={`website-shell ${landingScope}`}>
      <LocalizedRouteSync />
      <DocumentTitleSync brochure={brochure} />
      {!brochure && <Navbar consoleUrl={consoleUrl} />}
      <Routes>
        <Route path="/" element={<LandingPage captchaSiteKey={captchaSiteKey} />} />
        <Route path="/dung-thu" element={<TrialPage captchaSiteKey={captchaSiteKey} />} />
        {LOCALIZED_ROUTES.map((route) => (
          <Route key={route.path} path={route.path} element={documentPage(route)} />
        ))}
        <Route path="/ung-dung" element={<Navigate to="/#ung-dung" replace />} />
        <Route
          path="/brochure"
          element={
            <Suspense fallback={null}>
              <BrochurePage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {!brochure && <Footer />}
      {!brochure && <ZaloFloat />}
    </div>
  );
}
// Read the pathname inside BrowserRouter so the deployment prefix is already removed.
function LocalizedWebsite({ captchaSiteKey }: { captchaSiteKey: string }) {
  const { pathname } = useLocation();
  return (
    <I18nProvider initialLang={matchLocalizedPath(pathname)?.lang}>
      <WebsiteRoutes captchaSiteKey={captchaSiteKey} />
    </I18nProvider>
  );
}

export function App({ captchaSiteKey }: { captchaSiteKey: string }) {
  useEffect(() => {
    window.dispatchEvent(new Event('stayflow:ready'));
  }, []);
  return (
    <StrictMode>
      <ThemeProvider>
        <LandingApiProvider>
          <TrialRequestProvider>
            <BrowserRouter basename="/landing-page/">
              <LocalizedWebsite captchaSiteKey={captchaSiteKey} />
            </BrowserRouter>
          </TrialRequestProvider>
        </LandingApiProvider>
      </ThemeProvider>
    </StrictMode>
  );
}
