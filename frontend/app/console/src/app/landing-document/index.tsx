import { Html, Head, Main, NextScript } from 'next/document';

const FONT_STYLESHEET = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';

export default function LandingDocument() {
  return (
    <Html lang="vi" data-theme="light">
      <Head>
        <link rel="icon" type="image/png" href="/landing-page/diid-logo.png" />
        <meta name="theme-color" content="#02929A" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <script src="/landing-page/boot.js" />
        <noscript>
          <link href={FONT_STYLESHEET} rel="stylesheet" />
        </noscript>
      </Head>
      <body>
        <Main />
        <noscript>Vui lòng bật JavaScript để sử dụng trang StayFlow.</noscript>
        <div id="boot-intro" className="boot-intro" hidden={true} aria-hidden="true">
          <div className="boot-signature">
            <div className="boot-mark">
              <img src="/landing-page/diid-logo.png" width="124" height="124" alt="" fetchPriority="high" />
            </div>
            <div className="boot-wordmark">
              <span className="boot-letter">D</span>
              <span className="boot-letter">i</span>
              <span className="boot-letter">R</span>
              <span className="boot-letter">o</span>
              <span className="boot-letter">o</span>
              <span className="boot-letter">m</span>
            </div>
            <div className="boot-flight" aria-hidden="true">
              <span></span>
              <span></span>
              <span></span>
            </div>
            <p className="boot-tagline">Vận hành liền mạch. Trọn vẹn trải nghiệm.</p>
          </div>
        </div>
        <script src="/landing-page/boot-intro.js" />
        <NextScript />
      </body>
    </Html>
  );
}
