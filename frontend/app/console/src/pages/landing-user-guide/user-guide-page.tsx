import { websitePath } from '@/shared/landing-platform';
import { LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './user-guide.module.css';
import DocumentReader, {
  DocumentBlock,
  DocumentFooterCard,
  DocumentHero,
  useDocumentReveal,
} from '@/widgets/landing-document-reader';
import { getUserGuide, type UserGuideContent } from '@/shared/landing-content';
import { GUIDE_TOPICS, localizedPath, type GuideTopic } from '@/shared/landing-routing';
import { useI18n, type Lang } from '@/shared/landing-i18n';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

/* User guide split per product, help-center style: a hub that routes each role
   to its product, then one article per product. */

function GuideTopicNav({ guide, lang, current }: { guide: UserGuideContent; lang: Lang; current?: GuideTopic }) {
  const items = [
    { key: 'hub', label: guide.ui.hubLabel, href: localizedPath('guide', lang), active: !current },
    ...GUIDE_TOPICS.map((topic) => ({
      key: topic,
      label: guide.topics[topic].label,
      href: localizedPath('guide', lang, topic),
      active: topic === current,
    })),
  ];
  return (
    <nav aria-label={guide.ui.topicNavAria} className={marketingClasses('guide-topic-nav')}>
      <ul className={marketingClasses('guide-topic-nav__list')}>
        {items.map((item) => (
          <li key={item.key}>
            <LinkButton
              noTextWrap
              href={websitePath(item.href)}
              intent="link"
              aria-current={item.active ? 'page' : undefined}
              className={marketingClasses(`guide-topic-nav__link ${item.active ? 'is-active' : ''}`)}
            >
              {item.label}
            </LinkButton>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function GuideHubPage({ guide, lang }: { guide: UserGuideContent; lang: Lang }) {
  const { hub, ui, topics } = guide;
  useDocumentReveal(guide);
  return (
    <main className={marketingClasses('bg-page pt-16 md:pt-[72px]')}>
      <DocumentHero meta={hub.meta}>
        <Text render="p" display="block" className={marketingClasses('max-w-2xl text-base leading-relaxed text-sub')}>
          {hub.intro}
        </Text>
      </DocumentHero>
      <GuideTopicNav guide={guide} lang={lang} />

      <div className={marketingClasses('guide-hub')}>
        <section aria-labelledby="guide-topics" className={marketingClasses('guide-hub__section')}>
          <Text render="h2" id="guide-topics" display="block" className={marketingClasses('guide-hub__title')}>
            {hub.topicsTitle}
          </Text>
          <ul className={marketingClasses('guide-cards')}>
            {GUIDE_TOPICS.map((topic) => (
              <li key={topic} className={marketingClasses('guide-cards__item')}>
                {topics[topic].image && (
                  <span className={marketingClasses('guide-card__media')} aria-hidden>
                    <img
                      src={websitePath(topics[topic].image.src)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className={marketingClasses(
                        `guide-card__image guide-card__image--${topics[topic].image.frame ?? 'screen'}`,
                      )}
                    />
                  </span>
                )}
                <LinkButton
                  noTextWrap
                  href={websitePath(localizedPath('guide', lang, topic))}
                  intent="link"
                  className={marketingClasses('guide-card')}
                >
                  <span className={marketingClasses('guide-card__label')}>{topics[topic].label}</span>
                  <span className={marketingClasses('guide-card__summary')}>{topics[topic].summary}</span>
                  <span className={marketingClasses('guide-card__audience')}>
                    {ui.audienceLabel}: {topics[topic].audience}
                  </span>
                  <span className={marketingClasses('guide-card__cta')}>{ui.openTopic} →</span>
                </LinkButton>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="guide-roles" className={marketingClasses('guide-hub__section')}>
          <Text render="h2" id="guide-roles" display="block" className={marketingClasses('guide-hub__title')}>
            {hub.rolesTitle}
          </Text>
          <DocumentBlock block={{ kind: 'table', head: hub.roles.head, rows: hub.roles.rows }} />
          <DocumentBlock block={hub.note} />
        </section>

        <section aria-labelledby="guide-glossary" className={marketingClasses('guide-hub__section')}>
          <Text render="h2" id="guide-glossary" display="block" className={marketingClasses('guide-hub__title')}>
            {hub.glossaryTitle}
          </Text>
          <DocumentBlock block={{ kind: 'dl', items: hub.glossary }} />
        </section>
      </div>
    </main>
  );
}

function GuideTopicPage({ guide, lang, topic }: { guide: UserGuideContent; lang: Lang; topic: GuideTopic }) {
  const article = guide.topics[topic];
  const next = GUIDE_TOPICS[GUIDE_TOPICS.indexOf(topic) + 1];
  return (
    <DocumentReader
      content={{ meta: article.meta, ui: guide.ui, sections: article.sections }}
      nav={<GuideTopicNav guide={guide} lang={lang} current={topic} />}
      footer={
        next && (
          <DocumentFooterCard
            title={`${guide.ui.nextTopic}: ${guide.topics[next].label}`}
            desc={guide.topics[next].summary}
            href={websitePath(localizedPath('guide', lang, next))}
            cta={guide.ui.openTopic}
          />
        )
      }
    />
  );
}

export default function UserGuidePage({ topic }: { topic?: GuideTopic }) {
  const { lang } = useI18n();
  const guide = getUserGuide(lang);
  // Each topic is its own article: remount so section observers start fresh.
  return topic ? (
    <GuideTopicPage key={topic} guide={guide} lang={lang} topic={topic} />
  ) : (
    <GuideHubPage guide={guide} lang={lang} />
  );
}
