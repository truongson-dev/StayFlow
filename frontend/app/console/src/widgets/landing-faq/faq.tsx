import { PlainButton } from '@/shared/landing-ui';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './faq.module.css';
import { useState } from 'react';
import { useI18n } from '@/shared/landing-i18n';
import { SectionHeading } from '@di/ui/marketing.web';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

export default function Faq() {
  const { t } = useI18n();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className={marketingClasses('section-y')}>
      <div className={marketingClasses('container-page')}>
        <SectionHeading title={t.faq.title} />

        <div className={marketingClasses('mx-auto mt-12 max-w-3xl space-y-3')}>
          {t.faq.items.map((item, i) => {
            const isOpen = open === i;
            return (
              <div
                key={i}
                className={marketingClasses(
                  `overflow-hidden rounded-2xl border bg-card shadow-sm transition-colors ${
                    isOpen ? 'border-brand' : 'border-line'
                  }`,
                )}
              >
                <PlainButton
                  onClick={() => setOpen(isOpen ? null : i)}
                  className={marketingClasses(
                    'flex w-full items-center justify-between gap-4 px-5 py-4 text-left sm:px-6',
                  )}
                  aria-expanded={isOpen}
                >
                  {/* A button centers its text; a question that wraps stays left-aligned like the answer. */}
                  <span
                    className={marketingClasses(
                      `min-w-0 flex-1 text-left text-[15px] font-semibold ${isOpen ? 'text-brand' : 'text-ink'}`,
                    )}
                  >
                    {item.q}
                  </span>
                  <span
                    className={marketingClasses(
                      `grid h-7 w-7 shrink-0 place-items-center rounded-full transition-all ${
                        isOpen ? 'rotate-45 bg-brand text-inverse' : 'bg-brand-soft text-brand'
                      }`,
                    )}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className={marketingClasses('h-4 w-4')}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                    >
                      <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                    </svg>
                  </span>
                </PlainButton>
                <div
                  className={marketingClasses('grid transition-all duration-300 ease-out')}
                  style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
                >
                  <div className={marketingClasses('overflow-hidden')}>
                    <Text
                      render="p"
                      display="block"
                      className={marketingClasses('px-5 pb-5 text-sm leading-relaxed text-sub sm:px-6')}
                    >
                      {item.a}
                    </Text>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
