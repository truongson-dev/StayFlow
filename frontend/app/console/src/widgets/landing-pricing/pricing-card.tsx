import { LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { subscriptionTermPrice, type SubscriptionPrices } from '@repo/entities/subscription';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './pricing.module.css';
import type { CSSProperties } from 'react';
import type { BillingDuration, Lang, PriceTier } from '@/shared/landing-i18n';
import { Icon } from '@di/ui/marketing.web';
import PricingFeatureList from './pricing-feature-list';
import { fillTemplate, formatVnd } from './pricing-utils';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

function LimitRow({ icon, text }: { icon: string; text: string }) {
  return (
    <div className={styles.limitRow}>
      <Icon name={icon} className={styles.limitIcon} />
      <span>{text}</span>
    </div>
  );
}

export default function PricingCard({
  tier,
  prices,
  priceStatus,
  duration,
  lang,
  index,
  savingsLabel,
  perMonthEquivalentTemplate,
  viewDetailsLabel,
  hideDetailsLabel,
  ctaLabel,
}: {
  tier: PriceTier;
  prices?: SubscriptionPrices['prices'];
  priceStatus: string;
  duration: BillingDuration;
  lang: Lang;
  index: number;
  savingsLabel: string;
  perMonthEquivalentTemplate: string;
  viewDetailsLabel: string;
  hideDetailsLabel: string;
  ctaLabel: string;
}) {
  const isCustom = tier.code === 'ENTERPRISE';
  const price = prices ? subscriptionTermPrice(prices, duration.months) : null;
  const priceMain = isCustom ? (tier.customPrice ?? '') : price ? formatVnd(price.total, lang) : priceStatus;
  const priceUnit = isCustom ? (tier.customSuffix ?? '') : price ? duration.unit : '';
  const originalPrice =
    price && price.savingsPercent > 0 && price.original !== null ? formatVnd(price.original, lang) : null;
  const savingsPercent = price?.savingsPercent ?? null;
  const equivalentLine =
    price && price.savingsPercent > 0
      ? fillTemplate(perMonthEquivalentTemplate, { price: formatVnd(price.equivalentMonthly, lang) })
      : null;

  const cardStyle: CSSProperties = { '--reveal-delay': `${index * 80}ms` } as CSSProperties;
  if (tier.elevated) {
    cardStyle.borderColor = 'color-mix(in srgb, var(--primary) 30%, var(--borderColor))';
  }

  return (
    <div
      className={marketingClasses(
        `reveal interactive-card relative flex h-full flex-col rounded-[2rem] border p-6 ${
          tier.featured ? 'border-brand bg-brand-subtle shadow-strong' : 'border-line bg-card shadow-soft'
        }`,
      )}
      style={cardStyle}
    >
      {tier.badge && (
        <span
          className={marketingClasses(
            'price-badge whitespace-nowrap rounded-full bg-brand px-3.5 py-1 text-[11px] font-bold uppercase tracking-wide text-inverse',
          )}
        >
          {tier.badge}
        </span>
      )}

      <Text render="h3" display="block" className={marketingClasses('text-lg font-extrabold text-ink')}>
        {tier.name}
      </Text>
      <Text
        render="p"
        display="block"
        className={marketingClasses('mt-2 min-h-[40px] text-sm leading-relaxed text-sub')}
      >
        {tier.tagline}
      </Text>

      <div className={marketingClasses('my-5 h-px w-full bg-line')} />

      <div>
        {originalPrice && (
          <div className={marketingClasses('flex items-center gap-2')}>
            <span className={marketingClasses('text-sm font-medium text-faint line-through')}>{originalPrice}</span>
            {savingsPercent !== null && (
              <span
                className={marketingClasses(
                  'inline-flex items-center rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand',
                )}
              >
                {savingsLabel} {savingsPercent}%
              </span>
            )}
          </div>
        )}
        <div className={marketingClasses('mt-1 flex flex-wrap items-end gap-1.5')}>
          <span
            className={marketingClasses(
              isCustom || price
                ? 'text-[1.85rem] font-extrabold leading-none tracking-tight text-ink'
                : 'text-sm font-semibold text-sub',
            )}
          >
            {priceMain}
          </span>
          {priceUnit && (
            <span className={marketingClasses('pb-1 text-[13px] font-medium text-faint')}>{priceUnit}</span>
          )}
        </div>
        {equivalentLine && (
          <Text render="p" display="block" className={marketingClasses('mt-1.5 text-xs text-faint')}>
            {equivalentLine}
          </Text>
        )}
      </div>

      <div className={`${styles.limits} ${tier.featured ? styles.limitsFeatured : ''}`}>
        <LimitRow icon="bed" text={tier.limits.rooms} />
        <LimitRow icon="users" text={tier.limits.staff} />
        <LimitRow icon="building" text={tier.limits.branches} />
      </div>

      <div className={marketingClasses('my-5 h-px w-full bg-line')} />

      <PricingFeatureList
        highlights={tier.highlights}
        moreFeatures={tier.moreFeatures}
        viewDetailsLabel={viewDetailsLabel}
        hideDetailsLabel={hideDetailsLabel}
      />

      <LinkButton
        noTextWrap
        href="#dang-ky"
        className={marketingClasses(
          `mt-6 w-full px-5 py-3 text-center text-sm ${tier.featured ? 'btn-primary' : 'btn-secondary'}`,
        )}
        intent={tier.featured ? 'primary' : 'outline'}
      >
        {ctaLabel}
      </LinkButton>
    </div>
  );
}
