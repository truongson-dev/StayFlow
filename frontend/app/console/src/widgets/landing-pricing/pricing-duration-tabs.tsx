import { PlainButton } from '@/shared/landing-ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './pricing.module.css';
import type { BillingDuration } from '@/shared/landing-i18n';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

export default function PricingDurationTabs({
  durations,
  activeKey,
  onChange,
}: {
  durations: BillingDuration[];
  activeKey: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className={marketingClasses('reveal mt-8 flex justify-center')}>
      <div
        className={marketingClasses(
          'no-scrollbar flex max-w-full gap-2 overflow-x-auto px-1 py-1 sm:flex-wrap sm:justify-center',
        )}
      >
        {durations.map((d) => {
          const isActive = d.key === activeKey;
          return (
            <PlainButton
              key={d.key}
              type="button"
              onClick={() => onChange(d.key)}
              aria-pressed={isActive}
              className={marketingClasses(
                `shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'border-brand bg-brand text-inverse shadow-sm'
                    : d.badge
                      ? 'border-brand/25 bg-brand-subtle text-brand hover:border-brand/50'
                      : 'border-line bg-card text-sub hover:border-line-strong hover:text-ink'
                }`,
              )}
            >
              {d.label}
              {d.badge && (
                <span
                  className={marketingClasses(
                    `ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                      isActive ? 'bg-white/25 text-inverse' : 'bg-brand text-inverse'
                    }`,
                  )}
                >
                  {d.badge}
                </span>
              )}
            </PlainButton>
          );
        })}
      </div>
    </div>
  );
}
