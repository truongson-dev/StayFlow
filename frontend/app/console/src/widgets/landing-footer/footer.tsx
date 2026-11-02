import { websitePath } from '@/shared/landing-platform';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './footer.module.css';
import { SOCIAL_LINKS, STORE_URL } from '@/shared/landing-content';
import { SocialIcon } from '@/shared/landing-ui';
import { useI18n } from '@/shared/landing-i18n';
import { isExternalLink, siteLinkHref } from '@/shared/landing-routing';
import { useLocation } from 'react-router-dom';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/** Staff app stores only; the front-desk extension is offered in the download section. */
const APP_STORES = [
  { label: 'Google Play', href: STORE_URL.playStore },
  { label: 'App Store', href: STORE_URL.appStore },
];

export default function Footer() {
  const { t, lang } = useI18n();
  const f = t.footer;
  const isHome = useLocation().pathname === '/';

  return (
    <footer id="lien-he" className={marketingClasses('footer-shell scroll-mt-20 text-on-strong')}>
      <div className={marketingClasses('container-page')}>
        <div className={marketingClasses('footer-main')}>
          <div className={marketingClasses('footer-brand')}>
            <div className={marketingClasses('flex items-center gap-2.5')}>
              <img
                src={websitePath('/diid-logo.png')}
                alt=""
                aria-hidden
                className={marketingClasses('h-10 w-10 rounded-xl')}
              />
              <span className={marketingClasses('text-lg font-extrabold tracking-tight text-on-strong')}>StayFlow</span>
            </div>
            <Text render="p" display="block" className={marketingClasses('footer-brand-desc')}>
              {f.brand}
            </Text>
            <div className={marketingClasses('footer-socials')} role="group" aria-label={f.follow}>
              {SOCIAL_LINKS.map((social) => (
                <a
                  key={social.id}
                  href={social.href}
                  target="_blank"
                  rel="noopener"
                  aria-label={social.label}
                  data-social={social.id}
                  className={marketingClasses('footer-social-link')}
                >
                  <SocialIcon id={social.id} className={marketingClasses('footer-social-icon')} />
                </a>
              ))}
            </div>
          </div>

          <div className={marketingClasses('footer-columns')}>
            {f.columns.map((col) => (
              <nav key={col.title} aria-label={col.title}>
                <Text render="h4" display="block" className={marketingClasses('footer-column-title')}>
                  {col.title}
                </Text>
                <ul className={marketingClasses('footer-column-list')}>
                  {col.items.map((item) => (
                    <li key={item.label}>
                      <a
                        href={siteLinkHref(item, lang, isHome)}
                        {...(isExternalLink(item) ? { target: '_blank', rel: 'noopener' } : {})}
                        className={marketingClasses('footer-link')}
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        {/* Stable company contact details; chat stays in the closing CTA and floating Zalo action. */}
        <dl className={marketingClasses('footer-contact')}>
          {f.contact.map((c) => (
            <div key={c.label} className={marketingClasses('footer-contact-item')}>
              <dt className={marketingClasses('footer-contact-label')}>{c.label}</dt>
              <dd className={marketingClasses('footer-contact-value')}>
                {c.href ? (
                  <a href={c.href} className={marketingClasses('footer-link')}>
                    {c.value}
                  </a>
                ) : (
                  c.value
                )}
              </dd>
            </div>
          ))}
        </dl>

        <div className={marketingClasses('footer-bottom')}>
          <div className={marketingClasses('footer-legal')}>
            <Text render="p" display="block" className={marketingClasses('footer-company')}>
              {f.company}
            </Text>
            <Text render="p" display="block" color="inherit">
              {f.copyright}
            </Text>
          </div>
          <div className={marketingClasses('footer-apps')}>
            <span className={marketingClasses('footer-apps-label')}>{f.getApp}</span>
            {APP_STORES.map((store) => (
              <a
                key={store.label}
                href={store.href}
                target="_blank"
                rel="noopener"
                className={marketingClasses('footer-chip')}
              >
                {store.label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
