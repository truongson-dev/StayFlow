import { PlainButton } from '@/shared/landing-ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './pricing.module.css';
import { useState } from 'react';
import { Icon } from '@di/ui/marketing.web';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

function FeatureItem({ label }: { label: string }) {
  return (
    <li className={marketingClasses('flex items-start gap-2.5 text-[13.5px]')}>
      <span
        className={marketingClasses(
          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-brand',
        )}
      >
        <Icon name="check" className={marketingClasses('h-3 w-3')} />
      </span>
      <span className={marketingClasses('text-sub')}>{label}</span>
    </li>
  );
}

export default function PricingFeatureList({
  highlights,
  moreFeatures,
  viewDetailsLabel,
  hideDetailsLabel,
}: {
  highlights: string[];
  moreFeatures: string[];
  viewDetailsLabel: string;
  hideDetailsLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const hasMore = moreFeatures.length > 0;

  return (
    <div className={marketingClasses('flex-1')}>
      <ul className={marketingClasses('space-y-2.5')}>
        {highlights.map((f) => (
          <FeatureItem key={f} label={f} />
        ))}
      </ul>

      {hasMore && (
        <>
          <div
            className={marketingClasses('grid transition-all duration-300 ease-out')}
            style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
          >
            <div className={marketingClasses('overflow-hidden')}>
              <ul className={marketingClasses('space-y-2.5 pt-2.5')}>
                {moreFeatures.map((f) => (
                  <FeatureItem key={f} label={f} />
                ))}
              </ul>
            </div>
          </div>

          <PlainButton
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={marketingClasses(
              'mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:text-brand-hover',
            )}
          >
            {open ? hideDetailsLabel : viewDetailsLabel}
            <svg
              viewBox="0 0 24 24"
              className={marketingClasses(`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`)}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            >
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </PlainButton>
        </>
      )}
    </div>
  );
}
