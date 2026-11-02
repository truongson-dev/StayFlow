import { Text, XStack } from '@di/ui';
import { PlainButton } from '@/shared/landing-ui';
import { useQuery } from '@tanstack/react-query';
import {
  publicSubscriptionPricesQueryOptions,
  subscriptionMaxSavings,
  subscriptionTermPrice,
} from '@repo/entities/subscription';
import { useLandingHttpClient } from '@/shared/landing-api';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './pricing.module.css';
import { useMemo, useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { SectionHeading } from '@di/ui/marketing.web';
import PricingDurationTabs from './pricing-duration-tabs';
import PricingCard from './pricing-card';
import { fillTemplate } from './pricing-utils';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

export default function PricingSection() {
  const { t, lang } = useI18n();
  const catalog = useQuery(publicSubscriptionPricesQueryOptions(useLandingHttpClient()));
  const [durationKey, setDurationKey] = useState(t.pricing.durations[0]?.key ?? '1m');

  const duration = useMemo(
    () => t.pricing.durations.find((d) => d.key === durationKey) ?? t.pricing.durations[0],
    [t.pricing.durations, durationKey],
  );

  const visibleCatalog = catalog.isError ? [] : (catalog.data ?? []);
  const maxSavingsPercent = subscriptionMaxSavings(visibleCatalog);
  const priceStatus = catalog.isPending ? t.pricing.loading : t.pricing.unavailable;
  const durations = t.pricing.durations.map((item) => ({
    ...item,
    badge: visibleCatalog.some((plan) => (subscriptionTermPrice(plan.prices, item.months)?.savingsPercent ?? 0) > 0)
      ? item.badge
      : undefined,
  }));

  const maxSavingsHint = fillTemplate(t.pricing.maxSavingsHint, { percent: maxSavingsPercent });

  if (!duration) return null;

  return (
    <section id="bang-gia" className={marketingClasses('section-y')}>
      <div className={marketingClasses('container-page')}>
        <SectionHeading title={t.pricing.title} desc={t.pricing.desc} />

        <PricingDurationTabs durations={durations} activeKey={duration.key} onChange={setDurationKey} />
        {catalog.isError && (
          <XStack gap={12} alignItems="center" justifyContent="center" flexWrap="wrap" marginTop={12}>
            <Text role="alert" className={marketingClasses('text-sm text-sub')}>
              {t.pricing.loadFailed}
            </Text>
            <PlainButton
              type="button"
              disabled={catalog.isFetching}
              className={marketingClasses('btn-secondary rounded-full px-4 py-2 text-sm')}
              onClick={() => void catalog.refetch()}
            >
              {t.pricing.retry}
            </PlainButton>
          </XStack>
        )}
        {maxSavingsPercent > 0 && (
          <Text render="p" display="block" className={marketingClasses('mt-3 text-center text-xs text-faint')}>
            {maxSavingsHint}
          </Text>
        )}
        <div className={marketingClasses('mt-10 grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4')}>
          {t.pricing.tiers.map((tier, i) => (
            <PricingCard
              key={tier.code}
              tier={tier}
              prices={visibleCatalog.find((plan) => plan.code === tier.code)?.prices}
              priceStatus={priceStatus}
              duration={duration}
              lang={lang}
              index={i}
              savingsLabel={t.pricing.savingsLabel}
              perMonthEquivalentTemplate={t.pricing.perMonthEquivalent}
              viewDetailsLabel={t.pricing.viewDetails}
              hideDetailsLabel={t.pricing.hideDetails}
              ctaLabel={t.pricing.ctaLabel}
            />
          ))}
        </div>

        <Text
          render="p"
          display="block"
          className={marketingClasses(
            'reveal mx-auto mt-10 max-w-2xl rounded-2xl border border-line bg-brand-subtle px-6 py-4 text-center text-sm leading-relaxed text-sub',
          )}
        >
          {t.pricing.note}
        </Text>
        <Text
          render="p"
          display="block"
          className={marketingClasses('reveal mx-auto mt-4 max-w-2xl text-center text-xs leading-relaxed text-faint')}
        >
          {t.pricing.noteSecondary} <span className={marketingClasses('mx-1')}>•</span> {t.pricing.noteScale}
        </Text>
      </div>
    </section>
  );
}
